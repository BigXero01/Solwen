import { Router, Request, Response } from 'express';
import { db } from '../db/client';
import { refreshPortfolio, getPortfolioHistory, autoCompound } from '../services/portfolio';
import { AppError } from '../middleware/errorHandler';

export const portfolioRoutes = Router();

// Get portfolio summary
portfolioRoutes.get('/:walletId', async (req: Request, res: Response) => {
  const portfolio = await refreshPortfolio(req.params.walletId);
  res.json(portfolio);
});

// Get portfolio positions
portfolioRoutes.get('/:walletId/positions', async (req: Request, res: Response) => {
  const { rows } = await db.query(
    `SELECT p.symbol, p.amount, p.avg_cost_usd, p.current_price_usd,
            p.current_value_usd, p.unrealized_pnl_usd, p.unrealized_pnl_percent,
            p.allocation_percent, p.updated_at,
            mp.price_change_24h
     FROM positions p
     LEFT JOIN market_prices mp ON mp.symbol = p.symbol
     WHERE p.wallet_id = $1
     ORDER BY p.current_value_usd DESC`,
    [req.params.walletId]
  );
  res.json(rows);
});

// Get equity curve
portfolioRoutes.get('/:walletId/equity', async (req: Request, res: Response) => {
  const { days = '30' } = req.query;
  const curve = await getPortfolioHistory(req.params.walletId, parseInt(days as string));
  res.json(curve);
});

// Get perp positions
portfolioRoutes.get('/:walletId/perp', async (req: Request, res: Response) => {
  const { rows } = await db.query(
    `SELECT * FROM perp_positions
     WHERE wallet_id = $1 AND status = 'open'
     ORDER BY opened_at DESC`,
    [req.params.walletId]
  );
  res.json(rows);
});

// Get PnL summary
portfolioRoutes.get('/:walletId/pnl', async (req: Request, res: Response) => {
  const { rows: trades } = await db.query(
    `SELECT
       SUM(CASE WHEN side = 'sell' AND trade_type = 'spot_sell' THEN value_usd ELSE 0 END) as realized_pnl,
       COUNT(*) as total_trades,
       SUM(value_usd) as total_volume,
       SUM(fee_usd) as total_fees
     FROM trades WHERE wallet_id = $1 AND status = 'confirmed'`,
    [req.params.walletId]
  );

  const { rows: snapshots } = await db.query(
    `SELECT total_value_usd FROM portfolio_snapshots
     WHERE wallet_id = $1 ORDER BY snapshot_at DESC LIMIT 1`,
    [req.params.walletId]
  );

  const { rows: dayAgo } = await db.query(
    `SELECT total_value_usd FROM portfolio_snapshots
     WHERE wallet_id = $1 AND snapshot_at >= NOW() - INTERVAL '25 hours'
     ORDER BY snapshot_at ASC LIMIT 1`,
    [req.params.walletId]
  );

  const currentValue = parseFloat(snapshots[0]?.total_value_usd ?? '0');
  const dayAgoValue = parseFloat(dayAgo[0]?.total_value_usd ?? currentValue.toString());
  const dailyPnl = currentValue - dayAgoValue;
  const dailyPnlPercent = dayAgoValue > 0 ? (dailyPnl / dayAgoValue) * 100 : 0;

  res.json({
    currentValueUsd: currentValue,
    dailyPnlUsd: dailyPnl,
    dailyPnlPercent,
    realizedPnl: parseFloat(trades[0]?.realized_pnl ?? '0'),
    totalTrades: parseInt(trades[0]?.total_trades ?? '0'),
    totalVolume: parseFloat(trades[0]?.total_volume ?? '0'),
    totalFees: parseFloat(trades[0]?.total_fees ?? '0'),
  });
});

// Trigger auto-compound
portfolioRoutes.post('/:walletId/compound', async (req: Request, res: Response) => {
  const { profitUsd } = req.body;
  if (!profitUsd || profitUsd < 10) throw new AppError(400, 'Minimum $10 profit required for auto-compound');
  await autoCompound(req.params.walletId, profitUsd);
  res.json({ success: true, message: `Auto-compound initiated for $${profitUsd.toFixed(2)} profit` });
});
