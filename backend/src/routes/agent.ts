import { Router, Request, Response } from 'express';
import { body, validationResult } from 'express-validator';
import { db } from '../db/client';
import { SolwenAgent } from '../agents/solwenAgent';
import { RiskEngine } from '../risk/riskEngine';
import { WebSocketManager } from '../services/websocket';
import { AppError } from '../middleware/errorHandler';

let agentInstance: SolwenAgent | null = null;

export function initializeAgentRoutes(wsManager: WebSocketManager, riskEngine: RiskEngine): Router {
  agentInstance = new SolwenAgent(riskEngine, wsManager);
  return agentRoutes;
}

export const agentRoutes = Router();

function getAgent(): SolwenAgent {
  if (!agentInstance) {
    const mockWsManager = { broadcastToWallet: () => {}, broadcast: () => {} } as unknown as WebSocketManager;
    const mockRiskEngine = {
      isKillSwitchActive: async () => false,
      getRiskSettings: async () => ({
        maxDailyLossPercent: 5, maxDrawdownPercent: 15,
        maxPositionSizePercent: 20, maxLeverage: 5,
        maxConcentrationPercent: 30, killSwitchEnabled: false,
        autoStopLoss: true, stopLossPercent: 5, takeProfitPercent: 10,
      }),
    } as unknown as RiskEngine;
    agentInstance = new SolwenAgent(mockRiskEngine, mockWsManager);
  }
  return agentInstance;
}

// Process natural language command
agentRoutes.post('/command', [
  body('walletId').isUUID(),
  body('command').trim().isLength({ min: 1, max: 2000 }),
], async (req: Request, res: Response) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw new AppError(400, errors.array()[0].msg);

  const { walletId, command } = req.body;

  const { rows } = await db.query('SELECT id FROM wallets WHERE id = $1 AND is_active = true', [walletId]);
  if (!rows.length) throw new AppError(404, 'Wallet not found');

  const agent = getAgent();
  const response = await agent.processCommand({ walletId, command });

  res.json(response);
});

// Get agent logs
agentRoutes.get('/logs/:walletId', async (req: Request, res: Response) => {
  const { limit = '100', logType } = req.query;

  let query = `SELECT id, log_type, message, data, severity, created_at
               FROM agent_logs WHERE wallet_id = $1`;
  const params: unknown[] = [req.params.walletId];

  if (logType) {
    query += ` AND log_type = $2`;
    params.push(logType);
  }

  query += ` ORDER BY created_at DESC LIMIT $${params.length + 1}`;
  params.push(parseInt(limit as string));

  const { rows } = await db.query(query, params);
  res.json(rows);
});

// Request market analysis
agentRoutes.post('/analyze/:walletId', async (req: Request, res: Response) => {
  const { rows } = await db.query(
    'SELECT id FROM wallets WHERE id = $1 AND is_active = true',
    [req.params.walletId]
  );
  if (!rows.length) throw new AppError(404, 'Wallet not found');

  const agent = getAgent();
  const analysis = await agent.generateMarketAnalysis(req.params.walletId);

  res.json({ analysis });
});

// Get rebalance plan
agentRoutes.post('/rebalance/:walletId', [
  body('targetAllocations').isObject(),
], async (req: Request, res: Response) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw new AppError(400, errors.array()[0].msg);

  const agent = getAgent();
  const plan = await agent.generateRebalancePlan(req.params.walletId, req.body.targetAllocations);

  res.json({ plan });
});

// Get agent status
agentRoutes.get('/status', async (_req: Request, res: Response) => {
  res.json({
    status: 'active',
    model: process.env.AI_MODEL || 'claude-opus-4-8',
    capabilities: ['spot_trading', 'perp_trading', 'portfolio_analysis', 'risk_management', 'rebalancing'],
    version: '1.0.0',
  });
});
