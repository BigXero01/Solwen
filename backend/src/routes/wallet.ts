import { Router, Request, Response } from 'express';
import { body, validationResult } from 'express-validator';
import { db } from '../db/client';
import {
  generateWallet,
  importFromSeedPhrase,
  importFromPrivateKey,
  decrypt,
} from '../blockchain/wallet';
import { getConnection } from '../blockchain/connection';
import { getSolBalance } from '../blockchain/wallet';
import { AppError } from '../middleware/errorHandler';

export const walletRoutes = Router();

// Generate new wallet
walletRoutes.post('/generate', [
  body('name').trim().isLength({ min: 1, max: 100 }).withMessage('Name required'),
], async (req: Request, res: Response) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw new AppError(400, errors.array()[0].msg);

  const { name } = req.body;
  const walletData = generateWallet();

  const { rows } = await db.query<{ id: string; public_key: string }>(
    `INSERT INTO wallets (name, public_key, encrypted_private_key, encrypted_seed_phrase, derivation_path)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, public_key`,
    [
      name,
      walletData.publicKey,
      walletData.encryptedPrivateKey,
      walletData.encryptedSeedPhrase ?? null,
      walletData.derivationPath,
    ]
  );

  // Initialize risk settings
  await db.query(
    'INSERT INTO risk_settings (wallet_id) VALUES ($1) ON CONFLICT DO NOTHING',
    [rows[0].id]
  );

  res.status(201).json({
    id: rows[0].id,
    publicKey: walletData.publicKey,
    seedPhrase: walletData.seedPhrase,
    message: 'IMPORTANT: Save your seed phrase securely. It will not be shown again.',
  });
});

// Import from seed phrase
walletRoutes.post('/import/seed', [
  body('name').trim().isLength({ min: 1, max: 100 }),
  body('seedPhrase').trim().isLength({ min: 12 }),
  body('derivationPath').optional().isString(),
], async (req: Request, res: Response) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw new AppError(400, errors.array()[0].msg);

  const { name, seedPhrase, derivationPath } = req.body;
  const walletData = importFromSeedPhrase(seedPhrase, derivationPath);

  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO wallets (name, public_key, encrypted_private_key, encrypted_seed_phrase, derivation_path)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (public_key) DO UPDATE SET name = $1
     RETURNING id`,
    [name, walletData.publicKey, walletData.encryptedPrivateKey, walletData.encryptedSeedPhrase ?? null, walletData.derivationPath]
  );

  await db.query('INSERT INTO risk_settings (wallet_id) VALUES ($1) ON CONFLICT DO NOTHING', [rows[0].id]);

  res.json({ id: rows[0].id, publicKey: walletData.publicKey });
});

// Import from private key
walletRoutes.post('/import/key', [
  body('name').trim().isLength({ min: 1, max: 100 }),
  body('privateKey').trim().isLength({ min: 64 }),
], async (req: Request, res: Response) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw new AppError(400, errors.array()[0].msg);

  const { name, privateKey } = req.body;
  const walletData = importFromPrivateKey(privateKey);

  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO wallets (name, public_key, encrypted_private_key)
     VALUES ($1, $2, $3)
     ON CONFLICT (public_key) DO UPDATE SET name = $1
     RETURNING id`,
    [name, walletData.publicKey, walletData.encryptedPrivateKey]
  );

  await db.query('INSERT INTO risk_settings (wallet_id) VALUES ($1) ON CONFLICT DO NOTHING', [rows[0].id]);

  res.json({ id: rows[0].id, publicKey: walletData.publicKey });
});

// List wallets
walletRoutes.get('/', async (_req: Request, res: Response) => {
  const { rows } = await db.query(
    `SELECT w.id, w.name, w.public_key, w.is_active, w.created_at,
            COALESCE(ps.total_value_usd, 0) as total_value_usd
     FROM wallets w
     LEFT JOIN LATERAL (
       SELECT total_value_usd FROM portfolio_snapshots
       WHERE wallet_id = w.id ORDER BY snapshot_at DESC LIMIT 1
     ) ps ON true
     WHERE w.is_active = true
     ORDER BY w.created_at DESC`
  );
  res.json(rows);
});

// Get wallet details
walletRoutes.get('/:id', async (req: Request, res: Response) => {
  const { rows } = await db.query(
    `SELECT id, name, public_key, is_active, is_hardware, derivation_path, created_at
     FROM wallets WHERE id = $1 AND is_active = true`,
    [req.params.id]
  );
  if (!rows.length) throw new AppError(404, 'Wallet not found');

  const connection = getConnection();
  const solBalance = await getSolBalance(connection, rows[0].public_key);

  res.json({ ...rows[0], solBalance });
});

// Get wallet balances
walletRoutes.get('/:id/balances', async (req: Request, res: Response) => {
  const { rows } = await db.query(
    'SELECT public_key FROM wallets WHERE id = $1 AND is_active = true',
    [req.params.id]
  );
  if (!rows.length) throw new AppError(404, 'Wallet not found');

  const connection = getConnection();
  const [solBalance, positions] = await Promise.all([
    getSolBalance(connection, rows[0].public_key),
    db.query(
      'SELECT symbol, amount, current_price_usd, current_value_usd, allocation_percent FROM positions WHERE wallet_id = $1',
      [req.params.id]
    ),
  ]);

  res.json({
    sol: solBalance,
    tokens: positions.rows,
  });
});

// Export private key (protected in production)
walletRoutes.post('/:id/export', async (req: Request, res: Response) => {
  if (process.env.NODE_ENV === 'production') {
    throw new AppError(403, 'Key export disabled in production');
  }

  const { rows } = await db.query(
    'SELECT encrypted_private_key FROM wallets WHERE id = $1',
    [req.params.id]
  );
  if (!rows.length) throw new AppError(404, 'Wallet not found');

  const privateKey = decrypt(rows[0].encrypted_private_key);
  res.json({ privateKey });
});

// Delete wallet
walletRoutes.delete('/:id', async (req: Request, res: Response) => {
  await db.query(
    'UPDATE wallets SET is_active = false WHERE id = $1',
    [req.params.id]
  );
  res.json({ success: true });
});
