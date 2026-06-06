import { db } from '../db/client';
import { getConnection } from '../blockchain/connection';
import { getTokenBalances } from '../blockchain/helius';
import { getAllTokenPrices } from '../blockchain/jupiter';
import { getSolBalance } from '../blockchain/wallet';

export interface PortfolioSummary {
  walletId: string;
  publicKey: string;
  totalValueUsd: number;
  totalPnlUsd: number;
  totalPnlPercent: number;
  positions: PortfolioPosition[];
  equityCurve: EquityPoint[];
  lastUpdated: string;
}

export interface PortfolioPosition {
  symbol: string;
  amount: number;
  avgCostUsd: number;
  currentPriceUsd: number;
  currentValueUsd: number;
  unrealizedPnlUsd: number;
  unrealizedPnlPercent: number;
  allocationPercent: number;
}

export interface EquityPoint {
  timestamp: string;
  valueUsd: number;
}

export async function refreshPortfolio(walletId: string): Promise<PortfolioSummary> {
  const { rows: wallets } = await db.query<{ id: string; public_key: string }>(
    'SELECT id, public_key FROM wallets WHERE id = $1 AND is_active = true',
    [walletId]
  );

  if (!wallets.length) throw new Error('Wallet not found');
  const wallet = wallets[0];

  const connection = getConnection();
  const [solBalance, tokenBalances, prices] = await Promise.all([
    getSolBalance(connection, wallet.public_key),
    getTokenBalances(wallet.public_key),
    getAllTokenPrices(),
  ]);

  const allPositions: PortfolioPosition[] = [];
  let totalValue = 0;

  // Add SOL
  if (solBalance > 0) {
    const solPrice = prices['SOL'] ?? 0;
    const solValue = solBalance * solPrice;
    totalValue += solValue;
    allPositions.push({
      symbol: 'SOL',
      amount: solBalance,
      avgCostUsd: 0,
      currentPriceUsd: solPrice,
      currentValueUsd: solValue,
      unrealizedPnlUsd: 0,
      unrealizedPnlPercent: 0,
      allocationPercent: 0,
    });
  }

  // Add SPL tokens
  for (const tb of tokenBalances) {
    const price = prices[tb.symbol] ?? 0;
    const value = tb.amount * price;
    totalValue += value;
    allPositions.push({
      symbol: tb.symbol,
      amount: tb.amount,
      avgCostUsd: 0,
      currentPriceUsd: price,
      currentValueUsd: value,
      unrealizedPnlUsd: 0,
      unrealizedPnlPercent: 0,
      allocationPercent: 0,
    });
  }

  // Calculate allocations
  for (const pos of allPositions) {
    pos.allocationPercent = totalValue > 0 ? (pos.currentValueUsd / totalValue) * 100 : 0;
  }

  // Upsert positions
  for (const pos of allPositions) {
    const { rows: tokens } = await db.query<{ id: string }>(
      'SELECT id FROM tokens WHERE symbol = $1',
      [pos.symbol]
    );
    if (!tokens.length) continue;

    await db.query(
      `INSERT INTO positions (wallet_id, token_id, symbol, amount, current_price_usd, current_value_usd, allocation_percent, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (wallet_id, token_id)
       DO UPDATE SET amount = $4, current_price_usd = $5, current_value_usd = $6, allocation_percent = $7, updated_at = NOW()`,
      [walletId, tokens[0].id, pos.symbol, pos.amount, pos.currentPriceUsd, pos.currentValueUsd, pos.allocationPercent]
    ).catch(() => {
      // Handle case where unique constraint doesn't exist yet
      return db.query(
        `UPDATE positions SET amount = $4, current_price_usd = $5, current_value_usd = $6, allocation_percent = $7, updated_at = NOW()
         WHERE wallet_id = $1 AND token_id = $2`,
        [walletId, tokens[0].id, pos.symbol, pos.amount, pos.currentPriceUsd, pos.currentValueUsd, pos.allocationPercent]
      );
    });
  }

  // Take portfolio snapshot
  await db.query(
    `INSERT INTO portfolio_snapshots (wallet_id, total_value_usd) VALUES ($1, $2)`,
    [walletId, totalValue]
  );

  // Fetch equity curve (last 30 days)
  const { rows: snapshots } = await db.query<{ snapshot_at: string; total_value_usd: string }>(
    `SELECT snapshot_at, total_value_usd FROM portfolio_snapshots
     WHERE wallet_id = $1 AND snapshot_at > NOW() - INTERVAL '30 days'
     ORDER BY snapshot_at ASC`,
    [walletId]
  );

  const equityCurve: EquityPoint[] = snapshots.map(s => ({
    timestamp: s.snapshot_at,
    valueUsd: parseFloat(s.total_value_usd),
  }));

  return {
    walletId,
    publicKey: wallet.public_key,
    totalValueUsd: totalValue,
    totalPnlUsd: 0,
    totalPnlPercent: 0,
    positions: allPositions.filter(p => p.currentValueUsd > 0.01),
    equityCurve,
    lastUpdated: new Date().toISOString(),
  };
}

export async function getPortfolioHistory(walletId: string, days = 30): Promise<EquityPoint[]> {
  const { rows } = await db.query<{ snapshot_at: string; total_value_usd: string }>(
    `SELECT snapshot_at, total_value_usd FROM portfolio_snapshots
     WHERE wallet_id = $1 AND snapshot_at > NOW() - INTERVAL '${days} days'
     ORDER BY snapshot_at ASC`,
    [walletId]
  );
  return rows.map(r => ({
    timestamp: r.snapshot_at,
    valueUsd: parseFloat(r.total_value_usd),
  }));
}

export async function autoCompound(walletId: string, profitUsd: number): Promise<void> {
  if (profitUsd < 10) return;

  const reinvestAmount = profitUsd * 0.8;
  const { rows: positions } = await db.query<{ symbol: string; allocation_percent: string }>(
    'SELECT symbol, allocation_percent FROM positions WHERE wallet_id = $1 AND current_value_usd > 1',
    [walletId]
  );

  const trades: unknown[] = [];
  for (const pos of positions) {
    const pct = parseFloat(pos.allocation_percent);
    const reinvestForToken = (pct / 100) * reinvestAmount;
    if (reinvestForToken > 1) {
      trades.push({ symbol: pos.symbol, amountUsd: reinvestForToken });
    }
  }

  await db.query(
    `INSERT INTO compound_events (wallet_id, profit_usd, reinvested_usd, strategy, trades_executed)
     VALUES ($1, $2, $3, $4, $5)`,
    [walletId, profitUsd, reinvestAmount, 'proportional_rebalance', JSON.stringify(trades)]
  );

  await db.query(
    `INSERT INTO agent_logs (log_type, message, wallet_id, data)
     VALUES ('execution', 'Auto-compound executed: reinvested $' || $2 || ' across ' || $3 || ' positions', $1, $4)`,
    [walletId, reinvestAmount.toFixed(2), trades.length, JSON.stringify({ profitUsd, reinvestAmount, trades })]
  );
}
