import axios from 'axios';
import {
  Connection,
  PublicKey,
  VersionedTransaction,
  TransactionMessage,
  AddressLookupTableAccount,
} from '@solana/web3.js';
import { Keypair } from '@solana/web3.js';
import Decimal from 'decimal.js';

const JUPITER_API = process.env.JUPITER_API_URL || 'https://quote-api.jup.ag/v6';

// Token mint addresses
export const TOKEN_MINTS: Record<string, string> = {
  SOL: 'So11111111111111111111111111111111111111112',
  USDC: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  JUP: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  JTO: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL',
  RAY: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
  RENDER: 'rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof',
  HNT: 'hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux',
  GRASS: 'Grass7B4RdKfBCjTKgSqnXkqjwiGvQyFbuSCUJr3XXjs',
  ONDO: '2zzC22UBgJGCYPdFyo7GDwz9RRs6YgFDCGpQTHBHBjAU',
  SYRUP: 'SyRUPa2sZBMcGHPSjMBcVjJYq4DdEyBBPSvr9jjLFxV',
};

export const TOKEN_DECIMALS: Record<string, number> = {
  SOL: 9, USDC: 6, JUP: 6, JTO: 9, RAY: 6,
  RENDER: 8, HNT: 8, GRASS: 9, ONDO: 6, SYRUP: 9,
};

export interface QuoteParams {
  inputMint: string;
  outputMint: string;
  amount: number;
  slippageBps?: number;
  swapMode?: 'ExactIn' | 'ExactOut';
}

export interface QuoteResponse {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string;
  swapMode: string;
  slippageBps: number;
  platformFee: null | { amount: string; feeBps: number };
  priceImpactPct: string;
  routePlan: RouteStep[];
  contextSlot: number;
  timeTaken: number;
}

interface RouteStep {
  swapInfo: {
    ammKey: string;
    label: string;
    inputMint: string;
    outputMint: string;
    inAmount: string;
    outAmount: string;
    feeAmount: string;
    feeMint: string;
  };
  percent: number;
}

export async function getQuote(params: QuoteParams): Promise<QuoteResponse> {
  const { data } = await axios.get(`${JUPITER_API}/quote`, {
    params: {
      inputMint: params.inputMint,
      outputMint: params.outputMint,
      amount: params.amount,
      slippageBps: params.slippageBps ?? 50,
      swapMode: params.swapMode ?? 'ExactIn',
    },
    timeout: 10000,
  });
  return data;
}

export async function getSwapTransaction(
  quote: QuoteResponse,
  userPublicKey: string,
  priorityFeeInMicroLamports = 1000
): Promise<string> {
  const { data } = await axios.post(`${JUPITER_API}/swap`, {
    quoteResponse: quote,
    userPublicKey,
    wrapAndUnwrapSol: true,
    useSharedAccounts: true,
    prioritizationFeeLamports: priorityFeeInMicroLamports,
    dynamicComputeUnitLimit: true,
  }, { timeout: 15000 });
  return data.swapTransaction;
}

export async function executeSwap(
  connection: Connection,
  keypair: Keypair,
  inputSymbol: string,
  outputSymbol: string,
  inputAmountUi: number,
  slippageBps = 50
): Promise<{ signature: string; inputAmount: number; outputAmount: number; priceImpact: number }> {
  const inputMint = TOKEN_MINTS[inputSymbol];
  const outputMint = TOKEN_MINTS[outputSymbol];
  if (!inputMint || !outputMint) throw new Error(`Unknown token: ${inputSymbol} or ${outputSymbol}`);

  const inputDecimals = TOKEN_DECIMALS[inputSymbol] ?? 9;
  const outputDecimals = TOKEN_DECIMALS[outputSymbol] ?? 9;

  const amountRaw = Math.floor(
    new Decimal(inputAmountUi).mul(new Decimal(10).pow(inputDecimals)).toNumber()
  );

  const quote = await getQuote({ inputMint, outputMint, amount: amountRaw, slippageBps });
  const swapTxBase64 = await getSwapTransaction(quote, keypair.publicKey.toBase58());

  const swapTxBuf = Buffer.from(swapTxBase64, 'base64');
  const transaction = VersionedTransaction.deserialize(swapTxBuf);

  const addressLookupTableAccounts = await Promise.all(
    transaction.message.addressTableLookups.map(async (lookup) => {
      const accountInfo = await connection.getAccountInfo(lookup.accountKey);
      if (!accountInfo) throw new Error(`ALT not found: ${lookup.accountKey.toBase58()}`);
      return new AddressLookupTableAccount({
        key: lookup.accountKey,
        state: AddressLookupTableAccount.deserialize(accountInfo.data),
      });
    })
  );

  transaction.sign([keypair]);

  const signature = await connection.sendTransaction(transaction, {
    skipPreflight: false,
    maxRetries: 3,
  });

  const latestBlockhash = await connection.getLatestBlockhash();
  await connection.confirmTransaction(
    { signature, ...latestBlockhash },
    'confirmed'
  );

  const outputAmountUi = new Decimal(quote.outAmount)
    .div(new Decimal(10).pow(outputDecimals))
    .toNumber();

  return {
    signature,
    inputAmount: inputAmountUi,
    outputAmount: outputAmountUi,
    priceImpact: parseFloat(quote.priceImpactPct),
  };
}

export async function getTokenPrice(symbol: string): Promise<number> {
  const mint = TOKEN_MINTS[symbol];
  if (!mint) throw new Error(`Unknown token: ${symbol}`);

  if (symbol === 'USDC') return 1.0;

  const usdcMint = TOKEN_MINTS['USDC'];
  const decimals = TOKEN_DECIMALS[symbol] ?? 9;
  const oneUnit = Math.pow(10, decimals);

  const quote = await getQuote({
    inputMint: mint,
    outputMint: usdcMint,
    amount: oneUnit,
  });

  return parseFloat(quote.outAmount) / Math.pow(10, 6);
}

export async function getAllTokenPrices(): Promise<Record<string, number>> {
  const prices: Record<string, number> = { USDC: 1.0 };
  const symbols = Object.keys(TOKEN_MINTS).filter(s => s !== 'USDC');

  const results = await Promise.allSettled(
    symbols.map(async (symbol) => ({
      symbol,
      price: await getTokenPrice(symbol),
    }))
  );

  for (const result of results) {
    if (result.status === 'fulfilled') {
      prices[result.value.symbol] = result.value.price;
    }
  }

  return prices;
}
