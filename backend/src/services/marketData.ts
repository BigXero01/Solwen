import { getAllTokenPrices } from '../blockchain/jupiter';
import { db } from '../db/client';
import { WebSocketManager } from './websocket';

const PRICE_UPDATE_INTERVAL = 15000; // 15 seconds
const SUPPORTED_SYMBOLS = ['SOL', 'USDC', 'JUP', 'JTO', 'RAY', 'RENDER', 'HNT', 'GRASS', 'ONDO', 'SYRUP'];

export interface MarketPrice {
  symbol: string;
  price: number;
  change24h: number;
  change7d: number;
  volume24h: number;
  updatedAt: string;
}

export class MarketDataService {
  private wsManager: WebSocketManager;
  private intervalId: NodeJS.Timeout | null = null;
  private prices: Map<string, MarketPrice> = new Map();
  private running = false;

  constructor(wsManager: WebSocketManager) {
    this.wsManager = wsManager;
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    await this.fetchAndBroadcast();
    this.intervalId = setInterval(() => this.fetchAndBroadcast(), PRICE_UPDATE_INTERVAL);
    console.log('[MarketData] Price feed started');
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  private async fetchAndBroadcast(): Promise<void> {
    try {
      const freshPrices = await getAllTokenPrices();
      const now = new Date().toISOString();

      const marketPrices: MarketPrice[] = [];
      for (const symbol of SUPPORTED_SYMBOLS) {
        const price = freshPrices[symbol] ?? 0;
        const prev = this.prices.get(symbol);
        const change24h = prev ? ((price - prev.price) / prev.price) * 100 : 0;

        const mp: MarketPrice = {
          symbol,
          price,
          change24h: prev?.change24h ?? change24h,
          change7d: prev?.change7d ?? 0,
          volume24h: prev?.volume24h ?? 0,
          updatedAt: now,
        };

        this.prices.set(symbol, mp);
        marketPrices.push(mp);

        await db.query(
          `INSERT INTO market_prices (symbol, price_usd, price_change_24h, fetched_at)
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (symbol) DO UPDATE
           SET price_usd = $2, price_change_24h = $3, fetched_at = NOW()`,
          [symbol, price, change24h]
        );
      }

      this.wsManager.broadcast('market_prices', marketPrices);
    } catch (err) {
      console.error('[MarketData] Fetch error:', err);
    }
  }

  getPrice(symbol: string): number {
    return this.prices.get(symbol)?.price ?? 0;
  }

  getAllPrices(): Map<string, MarketPrice> {
    return this.prices;
  }

  getPricesArray(): MarketPrice[] {
    return Array.from(this.prices.values());
  }
}
