import { Keypair, Connection, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from 'bip39';
import { derivePath } from 'ed25519-hd-key';
import bs58 from 'bs58';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto';

const ENCRYPTION_ALGORITHM = 'aes-256-gcm';
const DEFAULT_DERIVATION_PATH = "m/44'/501'/0'/0'";

export interface WalletData {
  publicKey: string;
  encryptedPrivateKey: string;
  encryptedSeedPhrase?: string;
  derivationPath: string;
}

export interface GeneratedWallet extends WalletData {
  seedPhrase: string;
}

function getEncryptionKey(): Buffer {
  const key = process.env.ENCRYPTION_KEY || 'solwen-default-key-change-in-prod!!';
  return scryptSync(key, 'solwen-salt', 32) as Buffer;
}

export function encrypt(text: string): string {
  const iv = randomBytes(16);
  const key = getEncryptionKey();
  const cipher = createCipheriv(ENCRYPTION_ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decrypt(encryptedText: string): string {
  const [ivHex, authTagHex, encryptedHex] = encryptedText.split(':');
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const encrypted = Buffer.from(encryptedHex, 'hex');
  const key = getEncryptionKey();
  const decipher = createDecipheriv(ENCRYPTION_ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  return decipher.update(encrypted) + decipher.final('utf8');
}

export function generateWallet(): GeneratedWallet {
  const seedPhrase = generateMnemonic(256);
  const seed = mnemonicToSeedSync(seedPhrase);
  const derivedKey = derivePath(DEFAULT_DERIVATION_PATH, seed.toString('hex')).key;
  const keypair = Keypair.fromSeed(derivedKey);

  return {
    publicKey: keypair.publicKey.toBase58(),
    encryptedPrivateKey: encrypt(bs58.encode(keypair.secretKey)),
    encryptedSeedPhrase: encrypt(seedPhrase),
    derivationPath: DEFAULT_DERIVATION_PATH,
    seedPhrase,
  };
}

export function importFromSeedPhrase(seedPhrase: string, derivationPath = DEFAULT_DERIVATION_PATH): WalletData {
  if (!validateMnemonic(seedPhrase)) {
    throw new Error('Invalid seed phrase');
  }
  const seed = mnemonicToSeedSync(seedPhrase);
  const derivedKey = derivePath(derivationPath, seed.toString('hex')).key;
  const keypair = Keypair.fromSeed(derivedKey);

  return {
    publicKey: keypair.publicKey.toBase58(),
    encryptedPrivateKey: encrypt(bs58.encode(keypair.secretKey)),
    encryptedSeedPhrase: encrypt(seedPhrase),
    derivationPath,
  };
}

export function importFromPrivateKey(privateKeyBase58: string): WalletData {
  const secretKey = bs58.decode(privateKeyBase58);
  const keypair = Keypair.fromSecretKey(secretKey);

  return {
    publicKey: keypair.publicKey.toBase58(),
    encryptedPrivateKey: encrypt(privateKeyBase58),
    derivationPath: DEFAULT_DERIVATION_PATH,
  };
}

export function getKeypairFromEncrypted(encryptedPrivateKey: string): Keypair {
  const privateKeyBase58 = decrypt(encryptedPrivateKey);
  const secretKey = bs58.decode(privateKeyBase58);
  return Keypair.fromSecretKey(secretKey);
}

export async function getSolBalance(connection: Connection, publicKey: string): Promise<number> {
  const pk = new PublicKey(publicKey);
  const balance = await connection.getBalance(pk);
  return balance / LAMPORTS_PER_SOL;
}
