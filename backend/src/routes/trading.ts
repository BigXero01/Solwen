import { Router, Request, Response } from 'express';
import { body, validationResult } from 'express-validator';
import { db } from '../db/client';
import { getConnection } from '../blockchain/connection';
import { getKeypairFromEncrypted } from '../blockchain/wallet';
import { executeSwap, getQuote, TOKEN_MINTS, TOKEN_DECIMALS } from '../blockchain/jupiter';
import { AppError } from '../middleware/errorHandler';
import Decimal from 'decimal.js';

export const tradingRoutes = Router();

// Get quote for spot trade
tradingRoutes.post('/quote', [
  body('inputSymbol').isIn(Object.keys(TOKEN_MINTS)),
  body('outputSymbol').isIn(Object.keys(TOKEN_MINTS)),
  body('inputAmount').isFloat({ min: 0.000001 }),
  body('slippageBps').optional().isInt({ min: 1, max: 500 }),
], async (req: Request, res: Response) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw new AppError(400, errors.array()[0].msg);

  const { inputSymbol, outputSymbol, inputAmount, slippageBps = 50 } = req.body;

  const inputMint = TOKEN_MINTS[inputSymbol as string];
  const outputMint = TOKEN_MINTS[outputSymbol as string];
  const inputDecimals = TOKEN_DECIMALS[inputSymbol as string] ?? 9;

  const amountRaw = Math.floor(
    new Decimal(inputAmount).mul(new Decimal(10).pow(inputDecimals)).toNumber()
  );

  const quote = await getQuote({
    inputMint,
    outputMint,
    amount: amountRaw,
    slippageBps,
  });

  const outputDecimals = TOKEN_DECIMALS[outputSymbol as string] ?? 9;
  const outputAmountUi = new Decimal(quote.outAmount)
    .div(new Decimal(10).pow(outputDecimals))
    .toNumber();

  res.json({
    inputSymbol,
    outputSymbol,
    inputAmount,
    outputAmount: outputAmountUi,
    priceImpact: parseFloat(quote.priceImpactPct),
    slippageBps: quote.slippageBps,
    route: quote.routePlan.map(r => r.swapInfo.label).join(' -> '),
  });
});

// Execute spot trade
tradingRoutes.post('/spot', [
  body('walletId').isUUID(),
  body('inputSymbol').isIn(Object.keys(TOKEN_MINTS)),
  body('outputSymbol').isIn(Object.keys(TOKEN_MINTS)),
  body('inputAmountUi').isFloat({ min: 0.000001 }),
  body('slippageBps').optional().isInt({ min: 1, max: 500 }),
  body('agentTriggered').optional().isBoolean(),
  body('agentReason').optional().isString(),
], async (req: Request, res: Response) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw new AppError(400, errors.array()[0].msg);

  const { walletId, inputSymbol, outputSymbol, inputAmountUi, slippageBps = 50, agentTriggered = false, agentReason } = req.body;

  // Check kill switch
  const { rows: riskRows } = await db.query(
    'SELECT kill_switch_enabled FROM risk_settings WHERE wallet_id = $1',
    [walletId]
  );
  if (riskRows[0]?.kill_switch_enabled) {
    throw new AppError(403, 'Trading suspended: Kill switch is active');
  }

  const { rows: wallets } = await db.query(
    'SELECT public_key, encrypted_private_key FROM wallets WHERE id = $1 AND is_active = true',
    [walletId]
  );
  if (!wallets.length) throw new AppError(404, 'Wallet not found');

  const keypair = getKeypairFromEncrypted(wallets[0].encrypted_private_key);
  const connection = getConnection();

  const { rows: priceRows } = await db.query(
    'SELECT price_usd FROM market_prices WHERE symbol = $1',
    [inputSymbol]
  );
  const inputPriceUsd = parseFloat(priceRows[0]?.price_usd ?? '0');
  const tradeValueUsd = inputAmountUi * inputPriceUsd;

  const result = await executeSwap(connection, keypair, inputSymbol, outputSymbol, inputAmountUi, slippageBps);

  const { rows: trade } = await db.query(
    `INSERT INTO trades (wallet_id, trade_type, symbol, side, amount, price_usd, value_usd, tx_signature, status, agent_triggered, agent_reason)
     VALUES ($1, 'spot_buy', $2, 'buy', $3, $4, $5, $6, 'confirmed', $7, $8)
     RETURNING id`,
    [walletId, outputSymbol, result.outputAmount, inputPriceUsd, tradeValueUsd, result.signature, agentTriggered, agentReason ?? null]
  );

  await db.query(
    `INSERT INTO agent_logs (wallet_id, trade_id, log_type, message, severity)
     VALUES ($1, $2, 'execution', $3, 'info')`,
    [walletId, trade.rows[0].id, `Swapped ${inputAmountUi} ${inputSymbol} → ${result.outputAmount.toFixed(6)} ${outputSymbol} | Impact: ${(result.priceImpact * 100).toFixed(3)}%`]
  );

  res.json({
    success: true,
    signature: result.signature,
    inputAmount: inputAmountUi,
    inputSymbol,
    outputAmount: result.outputAmount,
    outputSymbol,
    priceImpact: result.priceImpact,
    explorerUrl: `https://solscan.io/tx/${result.signature}`,
  });
});

// Get trade history
tradingRoutes.get('/history/:walletId', async (req: Request, res: Response) => {
  const { limit = '50', offset = '0' } = req.query;

  const { rows } = await db.query(
    `SELECT id, trade_type, symbol, side, amount, price_usd, value_usd, fee_usd,
            slippage_percent, tx_signature, status, agent_triggered, agent_reason, executed_at
     FROM trades WHERE wallet_id = $1
     ORDER BY executed_at DESC LIMIT $2 OFFSET $3`,
    [req.params.walletId, parseInt(limit as string), parseInt(offset as string)]
  );

  res.json(rows);
});

// Get open orders
tradingRoutes.get('/orders/:walletId', async (req: Request, res: Response) => {
  const { rows } = await db.query(
    `SELECT * FROM orders WHERE wallet_id = $1 AND status = 'open' ORDER BY created_at DESC`,
    [req.params.walletId]
  );
  res.json(rows);
});

// Cancel order
tradingRoutes.delete('/orders/:orderId', async (req: Request, res: Response) => {
  await db.query(
    "UPDATE orders SET status = 'cancelled' WHERE id = $1",
    [req.params.orderId]
  );
  res.json({ success: true });
});

// Get perpetual positions
tradingRoutes.get('/perp/:walletId', async (req: Request, res: Response) => {
  const { rows } = await db.query(
    `SELECT * FROM perp_positions WHERE wallet_id = $1 AND status = 'open' ORDER BY opened_at DESC`,
    [req.params.walletId]
  );
  res.json(rows);
});
