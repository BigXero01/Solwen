import cron from 'node-cron';
import { db } from '../db/client';
import { RiskEngine } from '../risk/riskEngine';
import { WebSocketManager } from '../services/websocket';
import { refreshPortfolio } from '../services/portfolio';
import { SolwenAgent } from './solwenAgent';

export class AgentScheduler {
  private wsManager: WebSocketManager;
  private riskEngine: RiskEngine;
  private agent: SolwenAgent;
  private tasks: cron.ScheduledTask[] = [];
  private running = false;

  constructor(wsManager: WebSocketManager, riskEngine: RiskEngine) {
    this.wsManager = wsManager;
    this.riskEngine = riskEngine;
    this.agent = new SolwenAgent(riskEngine, wsManager);
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;

    // Portfolio refresh every 5 minutes
    this.tasks.push(
      cron.schedule('*/5 * * * *', () => this.refreshAllPortfolios())
    );

    // Market analysis every 30 minutes
    this.tasks.push(
      cron.schedule('*/30 * * * *', () => this.runScheduledAnalysis())
    );

    // Risk checks every minute
    this.tasks.push(
      cron.schedule('* * * * *', () => this.riskEngine['runRiskChecks']())
    );

    // Daily PnL summary at midnight UTC
    this.tasks.push(
      cron.schedule('0 0 * * *', () => this.generateDailySummary())
    );

    console.log('[AgentScheduler] Started with 4 scheduled tasks');
  }

  async stop(): Promise<void> {
    this.running = false;
    for (const task of this.tasks) {
      task.stop();
    }
    this.tasks = [];
  }

  private async refreshAllPortfolios(): Promise<void> {
    try {
      const { rows: wallets } = await db.query<{ id: string }>(
        'SELECT id FROM wallets WHERE is_active = true'
      );

      for (const wallet of wallets) {
        const portfolio = await refreshPortfolio(wallet.id);
        this.wsManager.broadcastToWallet(wallet.id, 'portfolio_update', portfolio);
      }
    } catch (err) {
      console.error('[Scheduler] Portfolio refresh error:', err);
    }
  }

  private async runScheduledAnalysis(): Promise<void> {
    try {
      const { rows: wallets } = await db.query<{ id: string }>(
        'SELECT id FROM wallets WHERE is_active = true'
      );

      for (const wallet of wallets) {
        const analysis = await this.agent.generateMarketAnalysis(wallet.id);
        this.wsManager.broadcastToWallet(wallet.id, 'market_analysis', { analysis });
      }
    } catch (err) {
      console.error('[Scheduler] Analysis error:', err);
    }
  }

  private async generateDailySummary(): Promise<void> {
    try {
      const { rows: wallets } = await db.query<{ id: string }>(
        'SELECT id FROM wallets WHERE is_active = true'
      );

      for (const wallet of wallets) {
        const { rows: snapshots } = await db.query(
          `SELECT total_value_usd, snapshot_at FROM portfolio_snapshots
           WHERE wallet_id = $1
           AND snapshot_at >= NOW() - INTERVAL '25 hours'
           ORDER BY snapshot_at ASC LIMIT 1`,
          [wallet.id]
        );

        if (snapshots.length > 0) {
          const startValue = parseFloat(snapshots[0].total_value_usd);
          const riskMetrics = await this.riskEngine.evaluateWalletRisk(wallet.id);
          const dailyPnl = riskMetrics.totalValueUsd - startValue;
          const dailyPnlPct = startValue > 0 ? (dailyPnl / startValue) * 100 : 0;

          await db.query(
            `INSERT INTO agent_logs (wallet_id, log_type, message, data)
             VALUES ($1, 'market_update', $2, $3)`,
            [
              wallet.id,
              `Daily Summary: PnL ${dailyPnl >= 0 ? '+' : ''}$${dailyPnl.toFixed(2)} (${dailyPnlPct.toFixed(2)}%)`,
              JSON.stringify({ dailyPnl, dailyPnlPct, riskScore: riskMetrics.riskScore }),
            ]
          );
        }
      }
    } catch (err) {
      console.error('[Scheduler] Daily summary error:', err);
    }
  }

  getAgent(): SolwenAgent {
    return this.agent;
  }
}
