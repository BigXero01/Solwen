'use client';

import { useQuery } from '@tanstack/react-query';
import { portfolioApi } from '@/lib/api';
import { formatUsd, formatPercent, formatNumber, pnlClass } from '@/lib/utils';
import { TrendingUp, TrendingDown, RefreshCw } from 'lucide-react';
import { EquityCurve } from './EquityCurve';
import { AllocationChart } from './AllocationChart';

interface PortfolioPanelProps {
  walletId: string;
}

export function PortfolioPanel({ walletId }: PortfolioPanelProps) {
  const { data: portfolio, isLoading, refetch } = useQuery({
    queryKey: ['portfolio', walletId],
    queryFn: () => portfolioApi.get(walletId),
    refetchInterval: 30000,
    enabled: !!walletId,
  });

  const { data: pnl } = useQuery({
    queryKey: ['pnl', walletId],
    queryFn: () => portfolioApi.pnl(walletId),
    refetchInterval: 30000,
    enabled: !!walletId,
  });

  if (isLoading) {
    return (
      <div className="h-full flex flex-col">
        <div className="panel-header">
          <div className="w-2 h-2 bg-terminal-accent rounded-full" />
          PORTFOLIO DASHBOARD
        </div>
        <div className="flex-1 flex items-center justify-center">
          <div className="text-terminal-muted text-xs">Loading portfolio data...</div>
        </div>
      </div>
    );
  }

  const positions = portfolio?.positions || [];
  const totalValue = portfolio?.totalValueUsd || 0;
  const dailyPnl = pnl?.dailyPnlUsd || 0;
  const dailyPnlPct = pnl?.dailyPnlPercent || 0;

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Header */}
      <div className="panel-header justify-between">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 bg-terminal-accent rounded-full" />
          PORTFOLIO DASHBOARD
        </div>
        <button onClick={() => refetch()} className="text-terminal-muted hover:text-terminal-accent transition-colors">
          <RefreshCw size={12} />
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-4 gap-0 border-b border-terminal-border flex-shrink-0">
        <div className="p-4 border-r border-terminal-border">
          <div className="text-terminal-muted text-xs mb-1">TOTAL EQUITY</div>
          <div className="text-terminal-accent text-xl font-bold terminal-glow">{formatUsd(totalValue)}</div>
        </div>
        <div className="p-4 border-r border-terminal-border">
          <div className="text-terminal-muted text-xs mb-1">DAILY P&L</div>
          <div className={`text-xl font-bold ${pnlClass(dailyPnl)}`}>
            {dailyPnl >= 0 ? '+' : ''}{formatUsd(dailyPnl)}
          </div>
          <div className={`text-xs ${pnlClass(dailyPnlPct)}`}>
            {formatPercent(dailyPnlPct)}
          </div>
        </div>
        <div className="p-4 border-r border-terminal-border">
          <div className="text-terminal-muted text-xs mb-1">TOTAL TRADES</div>
          <div className="text-terminal-text text-xl font-bold">{pnl?.totalTrades || 0}</div>
          <div className="text-xs text-terminal-muted">Vol: {formatUsd(pnl?.totalVolume || 0)}</div>
        </div>
        <div className="p-4">
          <div className="text-terminal-muted text-xs mb-1">POSITIONS</div>
          <div className="text-terminal-text text-xl font-bold">{positions.length}</div>
          <div className="text-xs text-terminal-muted">Active</div>
        </div>
      </div>

      {/* Charts + Table */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left: Charts */}
        <div className="w-1/3 flex flex-col border-r border-terminal-border">
          <div className="flex-1 p-3 border-b border-terminal-border">
            <div className="text-xs text-terminal-muted mb-2 tracking-wider">EQUITY CURVE (30D)</div>
            <EquityCurve walletId={walletId} />
          </div>
          <div className="flex-1 p-3">
            <div className="text-xs text-terminal-muted mb-2 tracking-wider">ALLOCATION</div>
            <AllocationChart positions={positions} />
          </div>
        </div>

        {/* Right: Positions table */}
        <div className="flex-1 overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-terminal-surface border-b border-terminal-border">
              <tr className="text-terminal-muted">
                <th className="text-left px-4 py-2 font-normal tracking-wider">ASSET</th>
                <th className="text-right px-4 py-2 font-normal tracking-wider">AMOUNT</th>
                <th className="text-right px-4 py-2 font-normal tracking-wider">PRICE</th>
                <th className="text-right px-4 py-2 font-normal tracking-wider">VALUE</th>
                <th className="text-right px-4 py-2 font-normal tracking-wider">P&L</th>
                <th className="text-right px-4 py-2 font-normal tracking-wider">ALLOC %</th>
              </tr>
            </thead>
            <tbody>
              {positions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-8 text-terminal-muted">
                    No positions found. Fund your wallet to begin trading.
                  </td>
                </tr>
              ) : (
                positions
                  .sort((a: { currentValueUsd: number }, b: { currentValueUsd: number }) => b.currentValueUsd - a.currentValueUsd)
                  .map((pos: {
                    symbol: string;
                    amount: number;
                    currentPriceUsd: number;
                    currentValueUsd: number;
                    unrealizedPnlUsd: number;
                    unrealizedPnlPercent: number;
                    allocationPercent: number;
                  }) => (
                    <tr key={pos.symbol} className="border-b border-terminal-border hover:bg-terminal-bg transition-colors">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="w-1.5 h-1.5 rounded-full bg-terminal-accent" />
                          <span className="font-bold text-terminal-accent">{pos.symbol}</span>
                        </div>
                      </td>
                      <td className="text-right px-4 py-2.5 text-terminal-text">
                        {formatNumber(pos.amount, 4)}
                      </td>
                      <td className="text-right px-4 py-2.5 text-terminal-text">
                        {formatUsd(pos.currentPriceUsd, 4)}
                      </td>
                      <td className="text-right px-4 py-2.5 text-terminal-text font-semibold">
                        {formatUsd(pos.currentValueUsd)}
                      </td>
                      <td className={`text-right px-4 py-2.5 font-semibold ${pnlClass(pos.unrealizedPnlUsd)}`}>
                        <div>{pos.unrealizedPnlUsd >= 0 ? '+' : ''}{formatUsd(pos.unrealizedPnlUsd)}</div>
                        <div className="text-[10px]">{formatPercent(pos.unrealizedPnlPercent)}</div>
                      </td>
                      <td className="text-right px-4 py-2.5">
                        <div className="flex items-center justify-end gap-2">
                          <div
                            className="h-1.5 rounded-full bg-terminal-accent"
                            style={{ width: `${Math.max(2, pos.allocationPercent)}%`, maxWidth: '60px' }}
                          />
                          <span className="text-terminal-muted">{pos.allocationPercent.toFixed(1)}%</span>
                        </div>
                      </td>
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
