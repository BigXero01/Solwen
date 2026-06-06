'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { riskApi } from '@/lib/api';
import { formatUsd, formatPercent, riskClass, riskScoreColor } from '@/lib/utils';
import { Shield, AlertTriangle, Activity, Zap, Settings } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

interface RiskPanelProps {
  walletId: string;
}

export function RiskPanel({ walletId }: RiskPanelProps) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'dashboard' | 'settings' | 'events'>('dashboard');
  const [settingsForm, setSettingsForm] = useState<Record<string, number | boolean>>({});

  const { data: metrics, isLoading } = useQuery({
    queryKey: ['risk-metrics', walletId],
    queryFn: () => riskApi.metrics(walletId),
    refetchInterval: 15000,
    enabled: !!walletId,
  });

  const { data: settings } = useQuery({
    queryKey: ['risk-settings', walletId],
    queryFn: () => riskApi.settings(walletId),
    enabled: !!walletId && tab === 'settings',
  });

  const { data: events } = useQuery({
    queryKey: ['risk-events', walletId],
    queryFn: () => riskApi.events(walletId),
    refetchInterval: 30000,
    enabled: !!walletId && tab === 'events',
  });

  const killSwitchMutation = useMutation({
    mutationFn: ({ active, reason }: { active: boolean; reason?: string }) =>
      riskApi.toggleKillSwitch(walletId, active, reason),
    onSuccess: (data) => {
      toast[data.killSwitchActive ? 'warning' : 'success'](
        `Kill switch ${data.killSwitchActive ? 'ACTIVATED' : 'DEACTIVATED'}`
      );
      queryClient.invalidateQueries({ queryKey: ['risk-metrics', walletId] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to toggle kill switch'),
  });

  const settingsMutation = useMutation({
    mutationFn: (settings: Record<string, unknown>) => riskApi.updateSettings(walletId, settings),
    onSuccess: () => {
      toast.success('Risk settings updated');
      queryClient.invalidateQueries({ queryKey: ['risk-settings', walletId] });
      setSettingsForm({});
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to update settings'),
  });

  if (isLoading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-terminal-muted text-xs">Loading risk data...</div>
      </div>
    );
  }

  const score = metrics?.riskScore ?? 0;
  const scoreColor = riskScoreColor(score);

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="panel-header justify-between">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full" style={{ background: scoreColor, boxShadow: `0 0 6px ${scoreColor}` }} />
          RISK MANAGEMENT ENGINE
        </div>
        <div className="flex gap-4">
          {(['dashboard', 'settings', 'events'] as const).map(t => (
            <button key={t} onClick={() => setTab(t)}
              className={cn('text-xs capitalize', tab === t ? 'text-terminal-accent' : 'text-terminal-muted hover:text-terminal-text')}
            >
              {t.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {tab === 'dashboard' && metrics && (
        <div className="flex-1 overflow-y-auto">
          {/* Risk Score Hero */}
          <div className="p-6 border-b border-terminal-border">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-terminal-muted text-xs mb-1">OVERALL RISK SCORE</div>
                <div className="flex items-baseline gap-3">
                  <span className="text-5xl font-bold" style={{ color: scoreColor, textShadow: `0 0 20px ${scoreColor}` }}>
                    {score.toFixed(0)}
                  </span>
                  <span className="text-terminal-muted">/100</span>
                  <span className={`text-lg font-bold ${riskClass(metrics.riskLevel)}`}>
                    {metrics.riskLevel}
                  </span>
                </div>
                {/* Score bar */}
                <div className="mt-3 h-2 bg-terminal-dim rounded-full w-64">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${score}%`, background: scoreColor, boxShadow: `0 0 8px ${scoreColor}` }}
                  />
                </div>
              </div>

              {/* Kill Switch */}
              <div className="text-center">
                <button
                  onClick={() => killSwitchMutation.mutate({
                    active: !metrics.killSwitchActive,
                    reason: metrics.killSwitchActive ? 'Manual deactivation' : 'Manual activation',
                  })}
                  disabled={killSwitchMutation.isPending}
                  className={cn(
                    'w-24 h-24 rounded-full border-4 flex flex-col items-center justify-center gap-1 transition-all font-bold text-xs',
                    metrics.killSwitchActive
                      ? 'border-terminal-red text-terminal-red bg-terminal-red/10 animate-pulse'
                      : 'border-terminal-muted text-terminal-muted hover:border-terminal-green hover:text-terminal-green'
                  )}
                >
                  <Shield size={20} />
                  <span>KILL</span>
                  <span>SWITCH</span>
                  <span className="text-[10px]">{metrics.killSwitchActive ? 'ACTIVE' : 'OFF'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Risk Metrics Grid */}
          <div className="grid grid-cols-3 border-b border-terminal-border">
            {[
              { label: 'DAILY P&L', value: formatUsd(metrics.dailyPnlUsd), sub: formatPercent(metrics.dailyPnlPercent), color: metrics.dailyPnlUsd >= 0 ? '#00ff88' : '#ff3366' },
              { label: 'DRAWDOWN', value: formatPercent(metrics.currentDrawdownPercent), sub: `Max: ${formatPercent(metrics.maxDrawdownPercent)}`, color: metrics.currentDrawdownPercent > 10 ? '#ff3366' : '#c8d8e8' },
              { label: 'TOTAL EQUITY', value: formatUsd(metrics.totalValueUsd), sub: 'Portfolio Value', color: '#00d4ff' },
              { label: 'EXPOSURE', value: formatUsd(metrics.totalExposureUsd), sub: 'Spot + Perp', color: '#c8d8e8' },
              { label: 'LEVERAGED EXP.', value: formatUsd(metrics.leveragedExposureUsd), sub: 'Perp Notional', color: metrics.leveragedExposureUsd > metrics.totalValueUsd * 3 ? '#ff8c00' : '#c8d8e8' },
              { label: 'CONCENTRATION', value: formatPercent(metrics.maxConcentrationPercent), sub: 'Largest Position', color: metrics.maxConcentrationPercent > 30 ? '#ff8c00' : '#c8d8e8' },
            ].map(({ label, value, sub, color }) => (
              <div key={label} className="p-4 border-r border-b border-terminal-border last:border-r-0">
                <div className="text-terminal-muted text-[10px] tracking-wider mb-1">{label}</div>
                <div className="text-lg font-bold" style={{ color }}>{value}</div>
                <div className="text-xs text-terminal-muted mt-0.5">{sub}</div>
              </div>
            ))}
          </div>

          {/* Active Alerts */}
          {metrics.alerts && metrics.alerts.length > 0 && (
            <div className="p-4 border-b border-terminal-border">
              <div className="flex items-center gap-2 mb-3 text-terminal-yellow">
                <AlertTriangle size={14} />
                <span className="text-xs font-bold tracking-wider">ACTIVE ALERTS ({metrics.alerts.length})</span>
              </div>
              <div className="space-y-2">
                {metrics.alerts.map((alert: { type: string; severity: string; message: string; value: number; threshold: number }, i: number) => (
                  <div key={i} className={cn(
                    'flex items-start gap-3 p-3 rounded border text-xs',
                    alert.severity === 'critical'
                      ? 'border-terminal-red bg-terminal-red/5 text-terminal-red'
                      : alert.severity === 'high'
                        ? 'border-terminal-yellow bg-terminal-yellow/5 text-terminal-yellow'
                        : 'border-terminal-border text-terminal-text'
                  )}>
                    <AlertTriangle size={12} className="flex-shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold">{alert.type}</div>
                      <div className="text-xs opacity-80 mt-0.5">{alert.message}</div>
                      <div className="text-[10px] mt-1 opacity-60">
                        Current: {alert.value.toFixed(2)} | Threshold: {alert.threshold.toFixed(2)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Risk limits visualization */}
          <div className="p-4">
            <div className="text-xs text-terminal-muted mb-3 tracking-wider flex items-center gap-2">
              <Activity size={12} />
              RISK LIMITS
            </div>
            <div className="space-y-3">
              {[
                { label: 'Daily Loss Limit', current: Math.abs(metrics.dailyPnlPercent), max: 5 },
                { label: 'Max Drawdown', current: metrics.currentDrawdownPercent, max: metrics.maxDrawdownPercent },
                { label: 'Concentration', current: metrics.maxConcentrationPercent, max: 30 },
              ].map(({ label, current, max }) => {
                const pct = Math.min(100, (current / max) * 100);
                const barColor = pct > 80 ? '#ff3366' : pct > 60 ? '#ff8c00' : '#00ff88';
                return (
                  <div key={label}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-terminal-muted">{label}</span>
                      <span className="text-terminal-text">{current.toFixed(2)}% / {max}%</span>
                    </div>
                    <div className="h-1.5 bg-terminal-dim rounded-full">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${pct}%`, background: barColor }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {tab === 'settings' && settings && (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="flex items-center gap-2 mb-6 text-terminal-accent">
            <Settings size={14} />
            <span className="text-xs font-bold tracking-wider">RISK PARAMETERS</span>
          </div>

          <div className="max-w-lg space-y-4">
            {[
              { key: 'maxDailyLossPercent', label: 'Max Daily Loss %', min: 0.5, max: 50, step: 0.5 },
              { key: 'maxDrawdownPercent', label: 'Max Drawdown %', min: 1, max: 100, step: 1 },
              { key: 'maxPositionSizePercent', label: 'Max Position Size %', min: 1, max: 100, step: 1 },
              { key: 'maxLeverage', label: 'Max Leverage', min: 1, max: 10, step: 0.5 },
              { key: 'maxConcentrationPercent', label: 'Max Concentration %', min: 5, max: 100, step: 5 },
              { key: 'stopLossPercent', label: 'Auto Stop Loss %', min: 0.5, max: 50, step: 0.5 },
              { key: 'takeProfitPercent', label: 'Auto Take Profit %', min: 0.5, max: 500, step: 0.5 },
            ].map(({ key, label, min, max, step }) => (
              <div key={key} className="flex items-center justify-between">
                <label className="text-xs text-terminal-muted">{label}</label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={min}
                    max={max}
                    step={step}
                    defaultValue={settings[key as keyof typeof settings] as number}
                    onChange={e => setSettingsForm(prev => ({ ...prev, [key]: parseFloat(e.target.value) }))}
                    className="w-20 bg-terminal-bg border border-terminal-border rounded px-2 py-1 text-xs text-terminal-text text-right focus:border-terminal-accent outline-none"
                  />
                  <span className="text-terminal-muted text-xs w-4">{key.includes('Leverage') ? 'x' : '%'}</span>
                </div>
              </div>
            ))}

            <div className="flex items-center justify-between pt-2 border-t border-terminal-border">
              <label className="text-xs text-terminal-muted">Auto Stop Loss</label>
              <button
                onClick={() => setSettingsForm(prev => ({
                  ...prev,
                  autoStopLoss: !(settingsForm.autoStopLoss ?? settings.autoStopLoss),
                }))}
                className={cn(
                  'w-10 h-5 rounded-full transition-colors relative',
                  (settingsForm.autoStopLoss ?? settings.autoStopLoss)
                    ? 'bg-terminal-green'
                    : 'bg-terminal-dim'
                )}
              >
                <div className={cn(
                  'absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform',
                  (settingsForm.autoStopLoss ?? settings.autoStopLoss) ? 'left-5' : 'left-0.5'
                )} />
              </button>
            </div>

            <button
              onClick={() => settingsMutation.mutate(settingsForm)}
              disabled={Object.keys(settingsForm).length === 0 || settingsMutation.isPending}
              className="w-full py-2.5 bg-terminal-accent text-terminal-bg font-bold text-sm rounded hover:opacity-90 disabled:opacity-40 transition-opacity mt-4"
            >
              {settingsMutation.isPending ? 'SAVING...' : 'SAVE RISK SETTINGS'}
            </button>
          </div>
        </div>
      )}

      {tab === 'events' && (
        <div className="flex-1 overflow-y-auto">
          {(!events || events.length === 0) ? (
            <div className="flex items-center justify-center h-full text-terminal-muted text-xs">
              No risk events recorded
            </div>
          ) : (
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-terminal-surface border-b border-terminal-border">
                <tr className="text-terminal-muted">
                  <th className="text-left px-4 py-2 font-normal">TIME</th>
                  <th className="text-left px-4 py-2 font-normal">EVENT TYPE</th>
                  <th className="text-left px-4 py-2 font-normal">SEVERITY</th>
                  <th className="text-left px-4 py-2 font-normal">DESCRIPTION</th>
                </tr>
              </thead>
              <tbody>
                {events.map((event: {
                  id: string;
                  created_at: string;
                  event_type: string;
                  severity: string;
                  description: string;
                }) => (
                  <tr key={event.id} className="border-b border-terminal-border hover:bg-terminal-bg">
                    <td className="px-4 py-2 text-terminal-muted">
                      {new Date(event.created_at).toLocaleTimeString('en-US', { hour12: false })}
                    </td>
                    <td className="px-4 py-2 text-terminal-text font-mono">{event.event_type}</td>
                    <td className="px-4 py-2">
                      <span className={cn(
                        'px-1.5 py-0.5 rounded text-[10px] font-bold',
                        event.severity === 'critical' ? 'bg-terminal-red/20 text-terminal-red' :
                          event.severity === 'high' ? 'bg-terminal-yellow/20 text-terminal-yellow' :
                            'bg-terminal-border text-terminal-muted'
                      )}>
                        {event.severity.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-terminal-muted">{event.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
