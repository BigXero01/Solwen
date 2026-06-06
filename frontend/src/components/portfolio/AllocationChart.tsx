'use client';

import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';

interface Position {
  symbol: string;
  currentValueUsd: number;
  allocationPercent: number;
}

interface AllocationChartProps {
  positions: Position[];
}

const COLORS = [
  '#00d4ff', '#00ff88', '#9945ff', '#ffd700', '#ff8c00',
  '#ff3366', '#00ffcc', '#ff6688', '#88ff00', '#0088ff',
];

export function AllocationChart({ positions }: AllocationChartProps) {
  if (!positions.length) {
    return (
      <div className="h-32 flex items-center justify-center">
        <div className="text-terminal-muted text-xs">No positions</div>
      </div>
    );
  }

  const data = positions
    .filter(p => p.currentValueUsd > 0)
    .sort((a, b) => b.currentValueUsd - a.currentValueUsd)
    .slice(0, 10);

  return (
    <div className="h-32 flex gap-2">
      <div className="flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="currentValueUsd"
              nameKey="symbol"
              cx="50%"
              cy="50%"
              innerRadius="40%"
              outerRadius="80%"
              paddingAngle={2}
              strokeWidth={0}
            >
              {data.map((_, index) => (
                <Cell key={index} fill={COLORS[index % COLORS.length]} opacity={0.85} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{
                background: '#0f1629',
                border: '1px solid #1e2d4a',
                fontSize: '10px',
                fontFamily: 'JetBrains Mono, monospace',
              }}
              formatter={(value: number, name: string) => [
                `$${value.toFixed(2)}`,
                name,
              ]}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>

      {/* Legend */}
      <div className="flex flex-col justify-center gap-1 text-xs">
        {data.slice(0, 5).map((pos, i) => (
          <div key={pos.symbol} className="flex items-center gap-1.5">
            <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: COLORS[i] }} />
            <span className="text-terminal-muted">{pos.symbol}</span>
            <span className="text-terminal-text">{pos.allocationPercent.toFixed(0)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}
