'use client';

import { useState, useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { agentApi } from '@/lib/api';
import { wsClient } from '@/lib/websocket';
import { formatTimestamp, truncate } from '@/lib/utils';
import { cn } from '@/lib/utils';
import { Activity, AlertTriangle, TrendingUp, Bot, Zap } from 'lucide-react';

interface AgentLog {
  id: string;
  log_type: string;
  message: string;
  severity: string;
  created_at: string;
  data?: Record<string, unknown>;
}

interface AgentLogsProps {
  walletId: string;
}

const LOG_ICONS: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  command: Bot,
  analysis: TrendingUp,
  decision: Zap,
  execution: Activity,
  risk_alert: AlertTriangle,
  market_update: TrendingUp,
  error: AlertTriangle,
};

const LOG_COLORS: Record<string, string> = {
  command: '#00d4ff',
  analysis: '#9945ff',
  decision: '#ffd700',
  execution: '#00ff88',
  risk_alert: '#ff3366',
  market_update: '#5a7a99',
  error: '#ff3366',
};

const SEVERITY_COLORS: Record<string, string> = {
  debug: '#5a7a99',
  info: '#c8d8e8',
  warn: '#ffd700',
  error: '#ff3366',
  critical: '#ff0044',
};

export function AgentLogs({ walletId }: AgentLogsProps) {
  const [liveLog, setLiveLog] = useState<AgentLog[]>([]);
  const [filter, setFilter] = useState<string>('all');
  const logsEndRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);

  const { data: historicalLogs } = useQuery({
    queryKey: ['agent-logs', walletId, filter],
    queryFn: () => agentApi.logs(walletId, 50, filter === 'all' ? undefined : filter),
    refetchInterval: 30000,
    enabled: !!walletId,
  });

  useEffect(() => {
    const unsub1 = wsClient.on('agent_response', (payload) => {
      const p = payload as { message: string };
      const newLog: AgentLog = {
        id: Date.now().toString(),
        log_type: 'decision',
        message: p.message,
        severity: 'info',
        created_at: new Date().toISOString(),
      };
      setLiveLog(prev => [newLog, ...prev].slice(0, 20));
    });

    const unsub2 = wsClient.on('risk_alert', (payload) => {
      const p = payload as { riskLevel: string };
      const newLog: AgentLog = {
        id: Date.now().toString(),
        log_type: 'risk_alert',
        message: `Risk level: ${p.riskLevel}`,
        severity: 'warn',
        created_at: new Date().toISOString(),
      };
      setLiveLog(prev => [newLog, ...prev].slice(0, 20));
    });

    const unsub3 = wsClient.on('market_analysis', (payload) => {
      const p = payload as { analysis: string };
      const newLog: AgentLog = {
        id: Date.now().toString(),
        log_type: 'analysis',
        message: truncate(p.analysis, 120),
        severity: 'info',
        created_at: new Date().toISOString(),
      };
      setLiveLog(prev => [newLog, ...prev].slice(0, 20));
    });

    return () => { unsub1(); unsub2(); unsub3(); };
  }, []);

  useEffect(() => {
    if (autoScroll) {
      logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [liveLog, historicalLogs, autoScroll]);

  const allLogs = [
    ...liveLog,
    ...(historicalLogs || []),
  ].slice(0, 100);

  const filteredLogs = filter === 'all' ? allLogs : allLogs.filter(l => l.log_type === filter);

  const LOG_TYPES = ['all', 'command', 'decision', 'execution', 'risk_alert', 'analysis'];

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="panel-header justify-between flex-shrink-0">
        <div className="flex items-center gap-2">
          <Activity size={10} />
          AGENT LOGS
        </div>
        <span className="text-terminal-green text-[10px]">LIVE</span>
      </div>

      {/* Filter tabs */}
      <div className="flex overflow-x-auto border-b border-terminal-border flex-shrink-0 px-2 pt-1">
        {LOG_TYPES.map(type => (
          <button
            key={type}
            onClick={() => setFilter(type)}
            className={cn(
              'text-[10px] px-2 py-1 whitespace-nowrap transition-colors capitalize',
              filter === type ? 'text-terminal-accent border-b border-terminal-accent' : 'text-terminal-muted hover:text-terminal-text'
            )}
          >
            {type === 'all' ? 'ALL' : type.replace('_', ' ').toUpperCase()}
          </button>
        ))}
      </div>

      {/* Logs */}
      <div
        className="flex-1 overflow-y-auto p-2 space-y-1.5 text-xs"
        onScroll={(e) => {
          const el = e.currentTarget;
          const isAtBottom = el.scrollHeight - el.scrollTop <= el.clientHeight + 50;
          setAutoScroll(isAtBottom);
        }}
      >
        {filteredLogs.length === 0 ? (
          <div className="text-center text-terminal-muted py-4">No logs</div>
        ) : (
          filteredLogs.map(log => {
            const Icon = LOG_ICONS[log.log_type] || Activity;
            const color = LOG_COLORS[log.log_type] || '#5a7a99';
            const sevColor = SEVERITY_COLORS[log.severity] || '#c8d8e8';

            return (
              <div
                key={log.id}
                className="flex gap-2 p-2 bg-terminal-bg border border-terminal-border rounded hover:border-terminal-accent/30 transition-colors"
              >
                <Icon size={10} style={{ color, flexShrink: 0, marginTop: 2 }} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 mb-0.5">
                    <span className="text-[10px] font-bold" style={{ color }}>
                      {log.log_type.replace('_', ' ').toUpperCase()}
                    </span>
                    <span className="text-terminal-muted text-[9px]">
                      {formatTimestamp(log.created_at)}
                    </span>
                  </div>
                  <p className="text-[10px] leading-relaxed break-words" style={{ color: sevColor }}>
                    {truncate(log.message, 150)}
                  </p>
                </div>
              </div>
            );
          })
        )}
        <div ref={logsEndRef} />
      </div>
    </div>
  );
}
