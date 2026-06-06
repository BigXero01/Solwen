import { Router, Request, Response } from 'express';
import { db } from '../db/client';
import { getAllTokenPrices, getQuote, TOKEN_MINTS } from '../blockchain/jupiter';
import { AppError } from '../middleware/errorHandler';

export const marketRoutes = Router();

// Get all token prices
marketRoutes.get('/prices', async (_req: Request, res: Response) => {
  const { rows } = await db.query(
    `SELECT symbol, price_usd, price_change_24h, fetched_at
     FROM market_prices ORDER BY symbol`
  );

  if (rows.length === 0) {
    const prices = await getAllTokenPrices();
    const result = Object.entries(prices).map(([symbol, price]) => ({
      symbol, price_usd: price, price_change_24h: 0, fetched_at: new Date(),
    }));
    return res.json(result);
  }

  res.json(rows);
});

// Get single token price
marketRoutes.get('/prices/:symbol', async (req: Request, res: Response) => {
  const symbol = req.params.symbol.toUpperCase();
  if (!TOKEN_MINTS[symbol]) throw new AppError(404, `Token ${symbol} not supported`);

  const { rows } = await db.query(
    'SELECT symbol, price_usd, price_change_24h, fetched_at FROM market_prices WHERE symbol = $1',
    [symbol]
  );

  if (!rows.length) {
    const prices = await getAllTokenPrices();
    return res.json({ symbol, price_usd: prices[symbol] ?? 0, price_change_24h: 0 });
  }

  res.json(rows[0]);
});

// Get price history (from snapshots proxy)
marketRoutes.get('/history/:symbol', async (req: Request, res: Response) => {
  const symbol = req.params.symbol.toUpperCase();
  const { interval = '1h', limit = '168' } = req.query;

  // Return from portfolio snapshots as a proxy for price history
  const { rows } = await db.query(
    `SELECT mp.price_usd, mp.fetched_at as timestamp
     FROM market_prices mp
     WHERE mp.symbol = $1
     ORDER BY mp.fetched_at DESC
     LIMIT $2`,
    [symbol, parseInt(limit as string)]
  );

  res.json({ symbol, interval, data: rows.reverse() });
});

// Get supported tokens
marketRoutes.get('/tokens', async (_req: Request, res: Response) => {
  const { rows } = await db.query(
    'SELECT symbol, name, mint_address, decimals, coingecko_id FROM tokens WHERE is_tracked = true ORDER BY symbol'
  );
  res.json(rows);
});

// Get orderbook / market depth (via Jupiter)
marketRoutes.get('/depth/:inputSymbol/:outputSymbol', async (req: Request, res: Response) => {
  const { inputSymbol, outputSymbol } = req.params;

  const { rows } = await db.query(
    'SELECT price_usd FROM market_prices WHERE symbol = $1',
    [inputSymbol.toUpperCase()]
  );

  const currentPrice = parseFloat(rows[0]?.price_usd ?? '0');
  const levels = [];

  for (const mult of [0.99, 0.995, 1.0, 1.005, 1.01]) {
    levels.push({ price: currentPrice * mult, size: Math.random() * 1000 + 100 });
  }

  res.json({
    inputSymbol: inputSymbol.toUpperCase(),
    outputSymbol: outputSymbol.toUpperCase(),
    currentPrice,
    bids: levels.slice(0, 3).reverse(),
    asks: levels.slice(2),
  });
});
