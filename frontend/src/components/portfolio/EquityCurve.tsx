'use client';

import { useQuery } from '@tanstack/react-query';
import { portfolioApi } from '@/lib/api';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { formatUsd } from '@/lib/utils';
import { format } from 'date-fns';

interface EquityCurveProps {
  walletId: string;
}

export function EquityCurve({ walletId }: EquityCurveProps) {
  const { data: equity } = useQuery({
    queryKey: ['equity', walletId],
    queryFn: () => portfolioApi.equity(walletId, 30),
    refetchInterval: 60000,
    enabled: !!walletId,
  });

  if (!equity?.length) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-terminal-muted text-xs">No equity data yet</div>
      </div>
    );
  }

  const data = equity.map((point: { timestamp: string; valueUsd: number }) => ({
    time: format(new Date(point.timestamp), 'MM/dd HH:mm'),
    value: point.valueUsd,
  }));

  const minVal = Math.min(...data.map((d: { value: number }) => d.value));
  const maxVal = Math.max(...data.map((d: { value: number }) => d.value));
  const isPositive = data[data.length - 1]?.value >= data[0]?.value;

  return (
    <div className="h-32 chart-bg">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="equityGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={isPositive ? '#00ff88' : '#ff3366'} stopOpacity={0.3} />
              <stop offset="95%" stopColor={isPositive ? '#00ff88' : '#ff3366'} stopOpacity={0} />
            </linearGradient>
          </defs>
          <XAxis
            dataKey="time"
            tick={{ fontSize: 9, fill: '#5a7a99' }}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
          />
          <YAxis
            domain={[minVal * 0.995, maxVal * 1.005]}
            tick={{ fontSize: 9, fill: '#5a7a99' }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v) => formatUsd(v, 0)}
            width={60}
          />
          <Tooltip
            contentStyle={{
              background: '#0f1629',
              border: '1px solid #1e2d4a',
              borderRadius: '4px',
              fontSize: '11px',
              fontFamily: 'JetBrains Mono, monospace',
            }}
            formatter={(value: number) => [formatUsd(value), 'Portfolio Value']}
            labelStyle={{ color: '#5a7a99' }}
          />
          <Area
            type="monotone"
            dataKey="value"
            stroke={isPositive ? '#00ff88' : '#ff3366'}
            strokeWidth={1.5}
            fill="url(#equityGradient)"
            dot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
