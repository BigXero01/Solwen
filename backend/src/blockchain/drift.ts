import {
  DriftClient,
  initialize,
  DriftEnv,
  BN,
  PerpMarketAccount,
  PositionDirection,
  OrderType,
  MarketType,
  getMarketOrderParams,
  getLimitOrderParams,
  BASE_PRECISION,
  QUOTE_PRECISION,
  convertToNumber,
  PRICE_PRECISION,
} from '@drift-labs/sdk';
import { Connection, Keypair, PublicKey } from '@solana/web3.js';
import { AnchorProvider, Wallet } from '@coral-xyz/anchor';
import Decimal from 'decimal.js';

export interface PerpMarketInfo {
  marketIndex: number;
  symbol: string;
  baseAssetSymbol: string;
  price: number;
  markPrice: number;
  fundingRate: number;
  openInterestLong: number;
  openInterestShort: number;
}

export interface OpenPerpPositionParams {
  symbol: string;
  side: 'long' | 'short';
  sizeUsd: number;
  leverage: number;
  orderType?: 'market' | 'limit';
  limitPrice?: number;
  stopLossPrice?: number;
  takeProfitPrice?: number;
}

export interface PerpPosition {
  marketIndex: number;
  symbol: string;
  side: 'long' | 'short';
  size: number;
  notionalUsd: number;
  entryPrice: number;
  markPrice: number;
  unrealizedPnl: number;
  liquidationPrice: number;
  leverage: number;
  margin: number;
}

// Drift market indexes for supported tokens
export const DRIFT_MARKETS: Record<string, number> = {
  SOL: 0,
  BTC: 1,
  ETH: 2,
  JTO: 16,
  JUP: 24,
  RAY: 7,
  RENDER: 12,
  HNT: 18,
};

export class DriftService {
  private driftClient: DriftClient | null = null;
  private connection: Connection;
  private keypair: Keypair;
  private initialized = false;

  constructor(connection: Connection, keypair: Keypair) {
    this.connection = connection;
    this.keypair = keypair;
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;

    const env = (process.env.DRIFT_ENV || 'mainnet-beta') as DriftEnv;
    const sdkConfig = initialize({ env });

    const wallet = new Wallet(this.keypair);
    const provider = new AnchorProvider(
      this.connection,
      wallet,
      { commitment: 'confirmed' }
    );

    this.driftClient = new DriftClient({
      connection: this.connection,
      wallet: provider.wallet,
      programID: new PublicKey(sdkConfig.DRIFT_PROGRAM_ID),
      env,
      accountSubscription: { type: 'polling', frequency: 1000 },
    });

    await this.driftClient.subscribe();
    this.initialized = true;
  }

  async openPerpPosition(params: OpenPerpPositionParams): Promise<string> {
    if (!this.driftClient) throw new Error('Drift client not initialized');

    const marketIndex = DRIFT_MARKETS[params.symbol];
    if (marketIndex === undefined) throw new Error(`Unsupported Drift market: ${params.symbol}`);

    const direction = params.side === 'long' ? PositionDirection.LONG : PositionDirection.SHORT;
    const markPrice = await this.getMarkPrice(marketIndex);

    const baseSize = new Decimal(params.sizeUsd * params.leverage)
      .div(markPrice)
      .mul(BASE_PRECISION.toString())
      .toFixed(0);

    let orderParams;
    if (params.orderType === 'limit' && params.limitPrice) {
      orderParams = getLimitOrderParams({
        marketIndex,
        direction,
        baseAssetAmount: new BN(baseSize),
        price: new BN(
          new Decimal(params.limitPrice).mul(PRICE_PRECISION.toString()).toFixed(0)
        ),
        marketType: MarketType.PERP,
      });
    } else {
      orderParams = getMarketOrderParams({
        marketIndex,
        direction,
        baseAssetAmount: new BN(baseSize),
        marketType: MarketType.PERP,
      });
    }

    const txSig = await this.driftClient.placePerpOrder(orderParams);

    // Set stop loss if provided
    if (params.stopLossPrice) {
      await this.placeStopLoss(marketIndex, params.side, parseFloat(baseSize), params.stopLossPrice);
    }

    return txSig;
  }

  async closePerpPosition(symbol: string, percentage = 100): Promise<string> {
    if (!this.driftClient) throw new Error('Drift client not initialized');

    const marketIndex = DRIFT_MARKETS[symbol];
    if (marketIndex === undefined) throw new Error(`Unsupported Drift market: ${symbol}`);

    const position = await this.getPosition(marketIndex);
    if (!position) throw new Error(`No open position for ${symbol}`);

    const closeSize = new Decimal(position.size)
      .mul(percentage / 100)
      .mul(BASE_PRECISION.toString())
      .toFixed(0);

    const direction = position.side === 'long' ? PositionDirection.SHORT : PositionDirection.LONG;

    const orderParams = getMarketOrderParams({
      marketIndex,
      direction,
      baseAssetAmount: new BN(closeSize),
      marketType: MarketType.PERP,
      reduceOnly: true,
    });

    return await this.driftClient.placePerpOrder(orderParams);
  }

  private async placeStopLoss(
    marketIndex: number,
    side: 'long' | 'short',
    baseSize: number,
    stopPrice: number
  ): Promise<void> {
    if (!this.driftClient) return;

    const direction = side === 'long' ? PositionDirection.SHORT : PositionDirection.LONG;

    const orderParams = getLimitOrderParams({
      marketIndex,
      direction,
      baseAssetAmount: new BN(baseSize),
      price: new BN(
        new Decimal(stopPrice).mul(PRICE_PRECISION.toString()).toFixed(0)
      ),
      marketType: MarketType.PERP,
      triggerCondition: side === 'long' ? { below: {} } : { above: {} },
      triggerPrice: new BN(
        new Decimal(stopPrice).mul(PRICE_PRECISION.toString()).toFixed(0)
      ),
      orderType: OrderType.TRIGGER_MARKET,
      reduceOnly: true,
    });

    await this.driftClient.placePerpOrder(orderParams);
  }

  async getPosition(marketIndex: number): Promise<PerpPosition | null> {
    if (!this.driftClient) throw new Error('Drift client not initialized');

    const user = this.driftClient.getUser();
    const position = user.getPerpPosition(marketIndex);
    if (!position || position.baseAssetAmount.eq(new BN(0))) return null;

    const markPrice = await this.getMarkPrice(marketIndex);
    const baseSize = convertToNumber(position.baseAssetAmount, BASE_PRECISION);
    const isLong = position.baseAssetAmount.gt(new BN(0));
    const entryPrice = convertToNumber(position.quoteAssetAmount, QUOTE_PRECISION) / Math.abs(baseSize);
    const notionalUsd = Math.abs(baseSize) * markPrice;
    const unrealizedPnl = isLong
      ? (markPrice - entryPrice) * Math.abs(baseSize)
      : (entryPrice - markPrice) * Math.abs(baseSize);

    const symbol = Object.keys(DRIFT_MARKETS).find(k => DRIFT_MARKETS[k] === marketIndex) || 'UNKNOWN';

    return {
      marketIndex,
      symbol,
      side: isLong ? 'long' : 'short',
      size: Math.abs(baseSize),
      notionalUsd,
      entryPrice: Math.abs(entryPrice),
      markPrice,
      unrealizedPnl,
      liquidationPrice: 0,
      leverage: 1,
      margin: notionalUsd,
    };
  }

  async getAllPositions(): Promise<PerpPosition[]> {
    if (!this.driftClient) throw new Error('Drift client not initialized');

    const positions: PerpPosition[] = [];
    for (const [, marketIndex] of Object.entries(DRIFT_MARKETS)) {
      const position = await this.getPosition(marketIndex);
      if (position) positions.push(position);
    }
    return positions;
  }

  async getMarkPrice(marketIndex: number): Promise<number> {
    if (!this.driftClient) throw new Error('Drift client not initialized');
    const market = this.driftClient.getPerpMarketAccount(marketIndex);
    if (!market) throw new Error(`Market ${marketIndex} not found`);
    return convertToNumber(market.amm.lastMarkPriceTwap, PRICE_PRECISION);
  }

  async getAccountValue(): Promise<number> {
    if (!this.driftClient) throw new Error('Drift client not initialized');
    const user = this.driftClient.getUser();
    const netUsdValue = user.getNetUsdValue();
    return convertToNumber(netUsdValue, QUOTE_PRECISION);
  }

  async dispose(): Promise<void> {
    if (this.driftClient) {
      await this.driftClient.unsubscribe();
      this.driftClient = null;
      this.initialized = false;
    }
  }
}
