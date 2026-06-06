import { Router, Request, Response } from 'express';
import { body, validationResult } from 'express-validator';
import { db } from '../db/client';
import { RiskEngine } from '../risk/riskEngine';
import { WebSocketManager } from '../services/websocket';
import { AppError } from '../middleware/errorHandler';

let riskEngineInstance: RiskEngine | null = null;

export function initializeRiskRoutes(wsManager: WebSocketManager): Router {
  riskEngineInstance = new RiskEngine(wsManager);
  return riskRoutes;
}

function getRiskEngine(): RiskEngine {
  if (!riskEngineInstance) {
    const mockWsManager = { broadcastToWallet: () => {}, broadcast: () => {} } as unknown as WebSocketManager;
    riskEngineInstance = new RiskEngine(mockWsManager);
  }
  return riskEngineInstance;
}

export const riskRoutes = Router();

// Get risk metrics
riskRoutes.get('/metrics/:walletId', async (req: Request, res: Response) => {
  const metrics = await getRiskEngine().evaluateWalletRisk(req.params.walletId);
  res.json(metrics);
});

// Get risk settings
riskRoutes.get('/settings/:walletId', async (req: Request, res: Response) => {
  const settings = await getRiskEngine().getRiskSettings(req.params.walletId);
  res.json(settings);
});

// Update risk settings
riskRoutes.put('/settings/:walletId', [
  body('maxDailyLossPercent').optional().isFloat({ min: 0.5, max: 50 }),
  body('maxDrawdownPercent').optional().isFloat({ min: 1, max: 100 }),
  body('maxPositionSizePercent').optional().isFloat({ min: 1, max: 100 }),
  body('maxLeverage').optional().isFloat({ min: 1, max: 10 }),
  body('maxConcentrationPercent').optional().isFloat({ min: 5, max: 100 }),
  body('killSwitchEnabled').optional().isBoolean(),
  body('autoStopLoss').optional().isBoolean(),
  body('stopLossPercent').optional().isFloat({ min: 0.5, max: 50 }),
  body('takeProfitPercent').optional().isFloat({ min: 0.5, max: 500 }),
], async (req: Request, res: Response) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw new AppError(400, errors.array()[0].msg);

  await getRiskEngine().updateRiskSettings(req.params.walletId, req.body);
  const updated = await getRiskEngine().getRiskSettings(req.params.walletId);
  res.json(updated);
});

// Toggle kill switch
riskRoutes.post('/kill-switch/:walletId', [
  body('active').isBoolean(),
  body('reason').optional().isString(),
], async (req: Request, res: Response) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) throw new AppError(400, errors.array()[0].msg);

  const { active, reason = 'Manual toggle' } = req.body;
  const engine = getRiskEngine();

  if (active) {
    await engine.activateKillSwitch(req.params.walletId, reason);
  } else {
    await engine.deactivateKillSwitch(req.params.walletId);
  }

  res.json({ killSwitchActive: active, reason });
});

// Get risk events
riskRoutes.get('/events/:walletId', async (req: Request, res: Response) => {
  const { limit = '50', resolved } = req.query;

  let query = 'SELECT * FROM risk_events WHERE wallet_id = $1';
  const params: unknown[] = [req.params.walletId];

  if (resolved !== undefined) {
    query += ` AND resolved = $2`;
    params.push(resolved === 'true');
  }

  query += ` ORDER BY created_at DESC LIMIT $${params.length + 1}`;
  params.push(parseInt(limit as string));

  const { rows } = await db.query(query, params);
  res.json(rows);
});

// Generate risk report
riskRoutes.get('/report/:walletId', async (req: Request, res: Response) => {
  const [metrics, events, settings] = await Promise.all([
    getRiskEngine().evaluateWalletRisk(req.params.walletId),
    db.query(
      `SELECT event_type, severity, description, created_at
       FROM risk_events WHERE wallet_id = $1 AND created_at > NOW() - INTERVAL '7 days'
       ORDER BY created_at DESC LIMIT 20`,
      [req.params.walletId]
    ),
    getRiskEngine().getRiskSettings(req.params.walletId),
  ]);

  res.json({
    generatedAt: new Date().toISOString(),
    metrics,
    recentEvents: events.rows,
    settings,
    summary: {
      overallRisk: metrics.riskLevel,
      riskScore: metrics.riskScore,
      killSwitchStatus: metrics.killSwitchActive ? 'ACTIVE' : 'INACTIVE',
      activeAlerts: metrics.alerts.length,
    },
  });
});
