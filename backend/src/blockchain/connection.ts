import { Connection, Commitment } from '@solana/web3.js';

let connection: Connection | null = null;

export function getConnection(commitment: Commitment = 'confirmed'): Connection {
  if (!connection) {
    const rpcUrl = process.env.HELIUS_RPC_URL || process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
    connection = new Connection(rpcUrl, {
      commitment,
      wsEndpoint: process.env.HELIUS_WS_URL,
      confirmTransactionInitialTimeout: 60000,
    });
  }
  return connection;
}

export function resetConnection(): void {
  connection = null;
}
