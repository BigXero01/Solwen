'use client';

import { useSolwenStore } from '@/lib/store';
import { formatUsd, formatPercent } from '@/lib/utils';
import { cn } from '@/lib/utils';

const TICKER_SYMBOLS = ['SOL', 'JUP', 'JTO', 'RAY', 'RENDER', 'HNT', 'GRASS', 'ONDO', 'SYRUP'];

export function MarketTicker() {
  const { prices } = useSolwenStore();

  const items = TICKER_SYMBOLS.map(symbol => ({
    symbol,
    data: prices[symbol],
  }));

  return (
    <div className="h-7 bg-terminal-surface border-b border-terminal-border flex items-center overflow-hidden flex-shrink-0">
      <div className="flex-shrink-0 px-3 text-xs text-terminal-accent font-bold tracking-wider border-r border-terminal-border">
        MARKETS
      </div>
      <div className="flex-1 overflow-hidden">
        <div
          className="flex gap-6 px-4 animate-none"
          style={{ whiteSpace: 'nowrap' }}
        >
          {items.map(({ symbol, data }) => (
            <div key={symbol} className="flex items-center gap-2 text-xs flex-shrink-0">
              <span className="text-terminal-accent font-semibold">{symbol}</span>
              <span className="text-terminal-text">{data ? formatUsd(data.price, 4) : '---'}</span>
              <span className={cn(
                'text-xs',
                !data ? 'text-terminal-muted' :
                  data.change24h > 0 ? 'positive' :
                    data.change24h < 0 ? 'negative' : 'neutral'
              )}>
                {data ? formatPercent(data.change24h) : ''}
              </span>
            </div>
          ))}

          {/* USDC always shown */}
          <div className="flex items-center gap-2 text-xs flex-shrink-0">
            <span className="text-terminal-accent font-semibold">USDC</span>
            <span className="text-terminal-text">$1.0000</span>
            <span className="neutral">+0.00%</span>
          </div>
        </div>
      </div>

      {/* Timestamp */}
      <div className="flex-shrink-0 px-3 text-xs text-terminal-muted border-l border-terminal-border">
        {new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' })}
      </div>
    </div>
  );
}
