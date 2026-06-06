import { db } from '../db/client';
import { WebSocketManager } from '../services/websocket';

export interface RiskMetrics {
  walletId: string;
  totalValueUsd: number;
  dailyPnlUsd: number;
  dailyPnlPercent: number;
  maxDrawdownPercent: number;
  currentDrawdownPercent: number;
  totalExposureUsd: number;
  leveragedExposureUsd: number;
  maxConcentrationPercent: number;
  riskScore: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  killSwitchActive: boolean;
  alerts: RiskAlert[];
}

export interface RiskAlert {
  type: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  message: string;
  value: number;
  threshold: number;
}

export interface RiskSettings {
  maxDailyLossPercent: number;
  maxDrawdownPercent: number;
  maxPositionSizePercent: number;
  maxLeverage: number;
  maxConcentrationPercent: number;
  killSwitchEnabled: boolean;
  autoStopLoss: boolean;
  stopLossPercent: number;
  takeProfitPercent: number;
}

export class RiskEngine {
  private wsManager: WebSocketManager;
  private intervalId: NodeJS.Timeout | null = null;
  private running = false;
  private peakValues: Map<string, number> = new Map();

  constructor(wsManager: WebSocketManager) {
    this.wsManager = wsManager;
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.intervalId = setInterval(() => this.runRiskChecks(), 30000);
    console.log('[RiskEngine] Started');
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  private async runRiskChecks(): Promise<void> {
    try {
      const { rows: wallets } = await db.query<{ id: string }>(
        'SELECT id FROM wallets WHERE is_active = true'
      );

      for (const wallet of wallets) {
        await this.evaluateWalletRisk(wallet.id);
      }
    } catch (err) {
      console.error('[RiskEngine] Check error:', err);
    }
  }

  async evaluateWalletRisk(walletId: string): Promise<RiskMetrics> {
    const settings = await this.getRiskSettings(walletId);
    const [currentValue, dailyStartValue, peakValue] = await this.getValueMetrics(walletId);

    const dailyPnlUsd = currentValue - dailyStartValue;
    const dailyPnlPercent = dailyStartValue > 0 ? (dailyPnlUsd / dailyStartValue) * 100 : 0;

    const peak = Math.max(peakValue, this.peakValues.get(walletId) ?? currentValue);
    this.peakValues.set(walletId, Math.max(peak, currentValue));

    const currentDrawdownPercent = peak > 0 ? ((peak - currentValue) / peak) * 100 : 0;

    const { rows: positions } = await db.query<{ current_value_usd: string; allocation_percent: string }>(
      'SELECT current_value_usd, allocation_percent FROM positions WHERE wallet_id = $1',
      [walletId]
    );

    const maxConcentration = positions.length > 0
      ? Math.max(...positions.map(p => parseFloat(p.allocation_percent)))
      : 0;

    const { rows: perpPositions } = await db.query<{ notional_usd: string; leverage: string }>(
      "SELECT notional_usd, leverage FROM perp_positions WHERE wallet_id = $1 AND status = 'open'",
      [walletId]
    );

    const leveragedExposure = perpPositions.reduce(
      (sum, p) => sum + parseFloat(p.notional_usd) * parseFloat(p.leverage),
      0
    );

    const alerts: RiskAlert[] = [];

    if (dailyPnlPercent <= -settings.maxDailyLossPercent) {
      alerts.push({
        type: 'DAILY_LOSS_LIMIT',
        severity: 'critical',
        message: `Daily loss limit breached: ${dailyPnlPercent.toFixed(2)}%`,
        value: Math.abs(dailyPnlPercent),
        threshold: settings.maxDailyLossPercent,
      });
    } else if (dailyPnlPercent <= -settings.maxDailyLossPercent * 0.8) {
      alerts.push({
        type: 'DAILY_LOSS_WARNING',
        severity: 'high',
        message: `Approaching daily loss limit: ${dailyPnlPercent.toFixed(2)}%`,
        value: Math.abs(dailyPnlPercent),
        threshold: settings.maxDailyLossPercent,
      });
    }

    if (currentDrawdownPercent >= settings.maxDrawdownPercent) {
      alerts.push({
        type: 'MAX_DRAWDOWN',
        severity: 'critical',
        message: `Maximum drawdown exceeded: ${currentDrawdownPercent.toFixed(2)}%`,
        value: currentDrawdownPercent,
        threshold: settings.maxDrawdownPercent,
      });
    }

    if (maxConcentration >= settings.maxConcentrationPercent) {
      alerts.push({
        type: 'CONCENTRATION_RISK',
        severity: 'high',
        message: `Position concentration too high: ${maxConcentration.toFixed(1)}%`,
        value: maxConcentration,
        threshold: settings.maxConcentrationPercent,
      });
    }

    const riskScore = this.calculateRiskScore({
      dailyLossRatio: Math.abs(dailyPnlPercent) / settings.maxDailyLossPercent,
      drawdownRatio: currentDrawdownPercent / settings.maxDrawdownPercent,
      concentrationRatio: maxConcentration / settings.maxConcentrationPercent,
      leverageRatio: leveragedExposure / (currentValue * settings.maxLeverage + 1),
    });

    const riskLevel = this.getRiskLevel(riskScore, alerts);

    // Handle kill switch
    const killSwitchActive = settings.killSwitchEnabled ||
      (riskLevel === 'CRITICAL' && (
        dailyPnlPercent <= -settings.maxDailyLossPercent ||
        currentDrawdownPercent >= settings.maxDrawdownPercent
      ));

    if (killSwitchActive && !settings.killSwitchEnabled) {
      await this.activateKillSwitch(walletId, `Automatic: ${alerts[0]?.message}`);
    }

    if (alerts.length > 0) {
      await this.persistRiskEvents(walletId, alerts);
      this.wsManager.broadcastToWallet(walletId, 'risk_alert', { alerts, riskLevel, riskScore });
    }

    const metrics: RiskMetrics = {
      walletId,
      totalValueUsd: currentValue,
      dailyPnlUsd,
      dailyPnlPercent,
      maxDrawdownPercent: settings.maxDrawdownPercent,
      currentDrawdownPercent,
      totalExposureUsd: currentValue,
      leveragedExposureUsd: leveragedExposure,
      maxConcentrationPercent: maxConcentration,
      riskScore,
      riskLevel,
      killSwitchActive,
      alerts,
    };

    return metrics;
  }

  private calculateRiskScore(ratios: {
    dailyLossRatio: number;
    drawdownRatio: number;
    concentrationRatio: number;
    leverageRatio: number;
  }): number {
    const score = (
      ratios.dailyLossRatio * 30 +
      ratios.drawdownRatio * 35 +
      ratios.concentrationRatio * 20 +
      ratios.leverageRatio * 15
    );
    return Math.min(100, Math.max(0, score * 100));
  }

  private getRiskLevel(score: number, alerts: RiskAlert[]): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
    const hasCritical = alerts.some(a => a.severity === 'critical');
    if (hasCritical || score >= 75) return 'CRITICAL';
    if (score >= 50) return 'HIGH';
    if (score >= 25) return 'MEDIUM';
    return 'LOW';
  }

  private async getValueMetrics(walletId: string): Promise<[number, number, number]> {
    const { rows } = await db.query<{ total_value_usd: string; snapshot_at: string }>(
      `SELECT total_value_usd, snapshot_at
       FROM portfolio_snapshots
       WHERE wallet_id = $1
       ORDER BY snapshot_at DESC
       LIMIT 288`, // ~24 hours at 5min intervals
      [walletId]
    );

    const currentValue = rows.length > 0 ? parseFloat(rows[0].total_value_usd) : 0;
    const dayAgoValue = rows.length > 0 ? parseFloat(rows[rows.length - 1].total_value_usd) : currentValue;
    const peakValue = rows.length > 0 ? Math.max(...rows.map(r => parseFloat(r.total_value_usd))) : currentValue;

    return [currentValue, dayAgoValue, peakValue];
  }

  async getRiskSettings(walletId: string): Promise<RiskSettings> {
    const { rows } = await db.query<{
      max_daily_loss_percent: string;
      max_drawdown_percent: string;
      max_position_size_percent: string;
      max_leverage: string;
      max_concentration_percent: string;
      kill_switch_enabled: boolean;
      auto_stop_loss: boolean;
      stop_loss_percent: string;
      take_profit_percent: string;
    }>(
      'SELECT * FROM risk_settings WHERE wallet_id = $1',
      [walletId]
    );

    if (!rows.length) {
      return {
        maxDailyLossPercent: parseFloat(process.env.MAX_DAILY_LOSS_PERCENT || '5'),
        maxDrawdownPercent: parseFloat(process.env.MAX_DRAWDOWN_PERCENT || '15'),
        maxPositionSizePercent: parseFloat(process.env.MAX_POSITION_SIZE_PERCENT || '20'),
        maxLeverage: parseFloat(process.env.MAX_LEVERAGE || '5'),
        maxConcentrationPercent: 30,
        killSwitchEnabled: false,
        autoStopLoss: true,
        stopLossPercent: 5,
        takeProfitPercent: 10,
      };
    }

    const r = rows[0];
    return {
      maxDailyLossPercent: parseFloat(r.max_daily_loss_percent),
      maxDrawdownPercent: parseFloat(r.max_drawdown_percent),
      maxPositionSizePercent: parseFloat(r.max_position_size_percent),
      maxLeverage: parseFloat(r.max_leverage),
      maxConcentrationPercent: parseFloat(r.max_concentration_percent),
      killSwitchEnabled: r.kill_switch_enabled,
      autoStopLoss: r.auto_stop_loss,
      stopLossPercent: parseFloat(r.stop_loss_percent),
      takeProfitPercent: parseFloat(r.take_profit_percent),
    };
  }

  async updateRiskSettings(walletId: string, settings: Partial<RiskSettings>): Promise<void> {
    await db.query(
      `INSERT INTO risk_settings (wallet_id, max_daily_loss_percent, max_drawdown_percent,
        max_position_size_percent, max_leverage, max_concentration_percent,
        kill_switch_enabled, auto_stop_loss, stop_loss_percent, take_profit_percent)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (wallet_id) DO UPDATE SET
         max_daily_loss_percent = COALESCE($2, risk_settings.max_daily_loss_percent),
         max_drawdown_percent = COALESCE($3, risk_settings.max_drawdown_percent),
         max_position_size_percent = COALESCE($4, risk_settings.max_position_size_percent),
         max_leverage = COALESCE($5, risk_settings.max_leverage),
         max_concentration_percent = COALESCE($6, risk_settings.max_concentration_percent),
         kill_switch_enabled = COALESCE($7, risk_settings.kill_switch_enabled),
         auto_stop_loss = COALESCE($8, risk_settings.auto_stop_loss),
         stop_loss_percent = COALESCE($9, risk_settings.stop_loss_percent),
         take_profit_percent = COALESCE($10, risk_settings.take_profit_percent),
         updated_at = NOW()`,
      [
        walletId,
        settings.maxDailyLossPercent,
        settings.maxDrawdownPercent,
        settings.maxPositionSizePercent,
        settings.maxLeverage,
        settings.maxConcentrationPercent,
        settings.killSwitchEnabled,
        settings.autoStopLoss,
        settings.stopLossPercent,
        settings.takeProfitPercent,
      ]
    );
  }

  async activateKillSwitch(walletId: string, reason: string): Promise<void> {
    await this.updateRiskSettings(walletId, { killSwitchEnabled: true });

    await db.query(
      `INSERT INTO risk_events (wallet_id, event_type, severity, description)
       VALUES ($1, 'KILL_SWITCH_ACTIVATED', 'critical', $2)`,
      [walletId, reason]
    );

    this.wsManager.broadcastToWallet(walletId, 'kill_switch_activated', { reason });
    console.error(`[RiskEngine] KILL SWITCH ACTIVATED for wallet ${walletId}: ${reason}`);
  }

  async deactivateKillSwitch(walletId: string): Promise<void> {
    await this.updateRiskSettings(walletId, { killSwitchEnabled: false });
    await db.query(
      `INSERT INTO risk_events (wallet_id, event_type, severity, description)
       VALUES ($1, 'KILL_SWITCH_DEACTIVATED', 'info', 'Kill switch manually deactivated')`,
      [walletId]
    );
  }

  async isKillSwitchActive(walletId: string): Promise<boolean> {
    const settings = await this.getRiskSettings(walletId);
    return settings.killSwitchEnabled;
  }

  private async persistRiskEvents(walletId: string, alerts: RiskAlert[]): Promise<void> {
    for (const alert of alerts) {
      if (alert.severity === 'high' || alert.severity === 'critical') {
        await db.query(
          `INSERT INTO risk_events (wallet_id, event_type, severity, description, current_value, threshold_value)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [walletId, alert.type, alert.severity, alert.message, alert.value, alert.threshold]
        );
      }
    }
  }
}
