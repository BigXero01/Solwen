'use client';

import { useQuery } from '@tanstack/react-query';
import { riskApi, agentApi } from '@/lib/api';
import { formatUsd, riskClass } from '@/lib/utils';
import { useSolwenStore } from '@/lib/store';

interface StatusBarProps {
  walletId: string;
}

export function StatusBar({ walletId }: StatusBarProps) {
  const { prices } = useSolwenStore();

  const { data: riskMetrics } = useQuery({
    queryKey: ['risk-metrics', walletId],
    queryFn: () => riskApi.metrics(walletId),
    refetchInterval: 30000,
    enabled: !!walletId,
  });

  const { data: agentStatus } = useQuery({
    queryKey: ['agent-status'],
    queryFn: agentApi.status,
    refetchInterval: 60000,
  });

  const solPrice = prices['SOL']?.price ?? 0;

  return (
    <div className="h-6 flex items-center justify-between px-4 bg-terminal-surface border-t border-terminal-border flex-shrink-0 text-[10px] font-mono">
      {/* Left */}
      <div className="flex items-center gap-4 text-terminal-muted">
        <span>SOL: <span className="text-terminal-text">{formatUsd(solPrice, 2)}</span></span>
        {riskMetrics && (
          <>
            <span>RISK: <span className={riskClass(riskMetrics.riskLevel)}>{riskMetrics.riskLevel}</span></span>
            <span>SCORE: <span className="text-terminal-text">{riskMetrics.riskScore?.toFixed(0) ?? '--'}</span></span>
            <span>DRAWDOWN: <span className="text-terminal-text">{riskMetrics.currentDrawdownPercent?.toFixed(2) ?? '0.00'}%</span></span>
          </>
        )}
      </div>

      {/* Center */}
      <div className="text-terminal-accent tracking-widest">
        SOLWEN v1.0.0 — AUTONOMOUS AI TRADING
      </div>

      {/* Right */}
      <div className="flex items-center gap-4 text-terminal-muted">
        {agentStatus && (
          <span>
            AGENT: <span className="text-terminal-green">{agentStatus.status?.toUpperCase()}</span>
          </span>
        )}
        <span>
          NETWORK: <span className="text-terminal-green">MAINNET</span>
        </span>
        <span className="text-terminal-muted">{new Date().toUTCString().slice(0, 25)} UTC</span>
      </div>
    </div>
  );
}
