import axios from 'axios';
import { TOKEN_MINTS } from './jupiter';

const HELIUS_API_KEY = process.env.HELIUS_API_KEY || '';
const HELIUS_BASE_URL = `https://api.helius.xyz/v0`;

export interface TokenBalance {
  symbol: string;
  mint: string;
  amount: number;
  decimals: number;
  usdValue?: number;
}

export interface HeliusTokenAccount {
  mint: string;
  amount: number;
  decimals: number;
  tokenAccount: string;
}

export async function getTokenBalances(walletAddress: string): Promise<TokenBalance[]> {
  try {
    const { data } = await axios.post(
      `https://mainnet.helius-rpc.com/?api-key=${HELIUS_API_KEY}`,
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'getTokenAccountsByOwner',
        params: [
          walletAddress,
          { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' },
          { encoding: 'jsonParsed' },
        ],
      },
      { timeout: 15000 }
    );

    const mintToSymbol = Object.fromEntries(
      Object.entries(TOKEN_MINTS).map(([sym, mint]) => [mint, sym])
    );

    const balances: TokenBalance[] = [];
    for (const account of (data.result?.value || [])) {
      const info = account.account?.data?.parsed?.info;
      if (!info) continue;

      const symbol = mintToSymbol[info.mint];
      if (!symbol) continue;

      const amount = parseFloat(info.tokenAmount?.uiAmountString || '0');
      if (amount <= 0) continue;

      balances.push({
        symbol,
        mint: info.mint,
        amount,
        decimals: info.tokenAmount?.decimals ?? 9,
      });
    }

    return balances;
  } catch (err) {
    console.error('[Helius] getTokenBalances error:', err);
    return [];
  }
}

export async function getTransactionHistory(
  walletAddress: string,
  limit = 50
): Promise<HeliusTransaction[]> {
  try {
    const { data } = await axios.get(
      `${HELIUS_BASE_URL}/addresses/${walletAddress}/transactions`,
      {
        params: { api_key: HELIUS_API_KEY, limit },
        timeout: 15000,
      }
    );
    return data || [];
  } catch (err) {
    console.error('[Helius] getTransactionHistory error:', err);
    return [];
  }
}

export interface HeliusTransaction {
  signature: string;
  timestamp: number;
  type: string;
  fee: number;
  nativeTransfers: Array<{
    fromUserAccount: string;
    toUserAccount: string;
    amount: number;
  }>;
  tokenTransfers: Array<{
    fromUserAccount: string;
    toUserAccount: string;
    mint: string;
    tokenAmount: number;
  }>;
}

export async function subscribeToWalletUpdates(
  walletAddress: string,
  webhookUrl: string
): Promise<{ webhookId: string }> {
  const { data } = await axios.post(
    `${HELIUS_BASE_URL}/webhooks`,
    {
      webhookURL: webhookUrl,
      transactionTypes: ['SWAP', 'TRANSFER', 'TOKEN_MINT'],
      accountAddresses: [walletAddress],
      webhookType: 'enhanced',
    },
    { params: { api_key: HELIUS_API_KEY } }
  );
  return { webhookId: data.webhookID };
}

export async function getAssetsByOwner(walletAddress: string): Promise<unknown[]> {
  try {
    const { data } = await axios.post(
      `https://mainnet.helius-rpc.com/?api-key=${HELIUS_API_KEY}`,
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'getAssetsByOwner',
        params: {
          ownerAddress: walletAddress,
          page: 1,
          limit: 100,
          displayOptions: { showFungible: true },
        },
      },
      { timeout: 15000 }
    );
    return data.result?.items || [];
  } catch (err) {
    console.error('[Helius] getAssetsByOwner error:', err);
    return [];
  }
}
