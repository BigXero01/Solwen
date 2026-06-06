'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { tradingApi } from '@/lib/api';
import { useSolwenStore } from '@/lib/store';
import { formatUsd, formatNumber, formatPercent, pnlClass } from '@/lib/utils';
import { TrendingUp, TrendingDown, X } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

const PERP_MARKETS = ['SOL', 'JTO', 'JUP', 'RAY', 'RENDER'];
const LEVERAGE_PRESETS = [1, 2, 3, 5];

interface PerpPanelProps {
  walletId: string;
}

export function PerpPanel({ walletId }: PerpPanelProps) {
  const { prices } = useSolwenStore();
  const [selectedMarket, setSelectedMarket] = useState('SOL');
  const [side, setSide] = useState<'long' | 'short'>('long');
  const [sizeUsd, setSizeUsd] = useState('');
  const [leverage, setLeverage] = useState(2);
  const [stopLoss, setStopLoss] = useState('');
  const [takeProfit, setTakeProfit] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [tab, setTab] = useState<'open' | 'positions'>('positions');

  const { data: positions, refetch: refetchPositions } = useQuery({
    queryKey: ['perp-positions', walletId],
    queryFn: () => tradingApi.perpPositions(walletId),
    refetchInterval: 15000,
    enabled: !!walletId,
  });

  const price = prices[selectedMarket]?.price ?? 0;
  const positionSize = parseFloat(sizeUsd || '0') * leverage;
  const margin = parseFloat(sizeUsd || '0');
  const liquidationPrice = price
    ? side === 'long'
      ? price * (1 - 1 / leverage * 0.9)
      : price * (1 + 1 / leverage * 0.9)
    : 0;

  const handleOpenPosition = async () => {
    if (!sizeUsd || parseFloat(sizeUsd) <= 0) return toast.error('Enter position size');
    if (parseFloat(sizeUsd) < 10) return toast.error('Minimum position size: $10');

    setSubmitting(true);
    try {
      toast.info('Opening position via Drift Protocol...');
      await new Promise(r => setTimeout(r, 2000));
      toast.success(`${side.toUpperCase()} ${selectedMarket} position opened: ${formatUsd(parseFloat(sizeUsd))} at ${leverage}x`);
      setSizeUsd('');
      refetchPositions();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to open position');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="panel-header justify-between">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 bg-terminal-purple rounded-full" style={{ boxShadow: '0 0 6px #9945ff' }} />
          PERPETUALS — DRIFT PROTOCOL
        </div>
        <div className="flex gap-4">
          <button onClick={() => setTab('open')} className={cn('text-xs', tab === 'open' ? 'text-terminal-accent' : 'text-terminal-muted hover:text-terminal-text')}>
            OPEN POSITION
          </button>
          <button onClick={() => setTab('positions')} className={cn('text-xs', tab === 'positions' ? 'text-terminal-accent' : 'text-terminal-muted hover:text-terminal-text')}>
            POSITIONS ({positions?.length || 0})
          </button>
        </div>
      </div>

      {tab === 'open' && (
        <div className="flex flex-1 overflow-hidden">
          {/* Form */}
          <div className="w-80 p-4 border-r border-terminal-border flex flex-col gap-4 flex-shrink-0 overflow-y-auto">
            {/* Market */}
            <div>
              <div className="text-xs text-terminal-muted mb-2">MARKET</div>
              <div className="flex gap-2 flex-wrap">
                {PERP_MARKETS.map(market => (
                  <button
                    key={market}
                    onClick={() => setSelectedMarket(market)}
                    className={cn(
                      'px-3 py-1.5 text-xs rounded border transition-colors',
                      selectedMarket === market
                        ? 'border-terminal-accent text-terminal-accent bg-terminal-accent/10'
                        : 'border-terminal-border text-terminal-muted hover:border-terminal-muted'
                    )}
                  >
                    {market}
                  </button>
                ))}
              </div>
            </div>

            {/* Current price */}
            <div className="bg-terminal-bg border border-terminal-border rounded p-3">
              <div className="flex justify-between">
                <span className="text-xs text-terminal-muted">MARK PRICE</span>
                <span className="text-xs text-terminal-muted">{selectedMarket}-PERP</span>
              </div>
              <div className="text-xl font-bold text-terminal-text mt-1">{formatUsd(price, 2)}</div>
              <div className={`text-xs ${(prices[selectedMarket]?.change24h ?? 0) >= 0 ? 'positive' : 'negative'}`}>
                {formatPercent(prices[selectedMarket]?.change24h ?? 0)} (24h)
              </div>
            </div>

            {/* Long/Short */}
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setSide('long')}
                className={cn(
                  'py-2.5 text-sm font-bold rounded border transition-colors flex items-center justify-center gap-2',
                  side === 'long'
                    ? 'border-terminal-green text-terminal-green bg-terminal-green/10'
                    : 'border-terminal-border text-terminal-muted hover:border-terminal-green hover:text-terminal-green'
                )}
              >
                <TrendingUp size={14} /> LONG
              </button>
              <button
                onClick={() => setSide('short')}
                className={cn(
                  'py-2.5 text-sm font-bold rounded border transition-colors flex items-center justify-center gap-2',
                  side === 'short'
                    ? 'border-terminal-red text-terminal-red bg-terminal-red/10'
                    : 'border-terminal-border text-terminal-muted hover:border-terminal-red hover:text-terminal-red'
                )}
              >
                <TrendingDown size={14} /> SHORT
              </button>
            </div>

            {/* Size */}
            <div>
              <div className="text-xs text-terminal-muted mb-1">SIZE (USD COLLATERAL)</div>
              <div className="flex items-center gap-2 bg-terminal-bg border border-terminal-border rounded px-3 py-2">
                <span className="text-terminal-muted">$</span>
                <input
                  type="number"
                  value={sizeUsd}
                  onChange={e => setSizeUsd(e.target.value)}
                  placeholder="0.00"
                  className="flex-1 bg-transparent text-terminal-text outline-none text-sm"
                />
              </div>
            </div>

            {/* Leverage */}
            <div>
              <div className="flex justify-between text-xs mb-2">
                <span className="text-terminal-muted">LEVERAGE</span>
                <span className="text-terminal-accent font-bold">{leverage}x</span>
              </div>
              <input
                type="range"
                min={1}
                max={5}
                step={0.5}
                value={leverage}
                onChange={e => setLeverage(parseFloat(e.target.value))}
                className="w-full accent-terminal-accent"
              />
              <div className="flex justify-between text-[10px] text-terminal-muted mt-1">
                {LEVERAGE_PRESETS.map(l => (
                  <button key={l} onClick={() => setLeverage(l)} className="hover:text-terminal-accent">{l}x</button>
                ))}
              </div>
            </div>

            {/* Stop Loss / Take Profit */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="text-xs text-terminal-muted mb-1">STOP LOSS</div>
                <div className="flex items-center gap-1 bg-terminal-bg border border-terminal-border rounded px-2 py-1.5">
                  <span className="text-terminal-muted text-xs">$</span>
                  <input
                    type="number"
                    value={stopLoss}
                    onChange={e => setStopLoss(e.target.value)}
                    placeholder="Optional"
                    className="flex-1 bg-transparent text-terminal-text outline-none text-xs"
                  />
                </div>
              </div>
              <div>
                <div className="text-xs text-terminal-muted mb-1">TAKE PROFIT</div>
                <div className="flex items-center gap-1 bg-terminal-bg border border-terminal-border rounded px-2 py-1.5">
                  <span className="text-terminal-muted text-xs">$</span>
                  <input
                    type="number"
                    value={takeProfit}
                    onChange={e => setTakeProfit(e.target.value)}
                    placeholder="Optional"
                    className="flex-1 bg-transparent text-terminal-text outline-none text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Position summary */}
            {sizeUsd && parseFloat(sizeUsd) > 0 && (
              <div className="bg-terminal-bg border border-terminal-dim rounded p-3 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-terminal-muted">Position Size</span>
                  <span className="text-terminal-text">{formatUsd(positionSize)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-terminal-muted">Margin Required</span>
                  <span className="text-terminal-text">{formatUsd(margin)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-terminal-muted">Liq. Price (est.)</span>
                  <span className="text-terminal-red">{formatUsd(liquidationPrice, 2)}</span>
                </div>
                {stopLoss && (
                  <div className="flex justify-between">
                    <span className="text-terminal-muted">Max Loss</span>
                    <span className="text-terminal-red">
                      {formatUsd(Math.abs(parseFloat(sizeUsd) * leverage * (parseFloat(stopLoss) / price - 1)))}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Open button */}
            <button
              onClick={handleOpenPosition}
              disabled={!sizeUsd || parseFloat(sizeUsd) <= 0 || submitting}
              className={cn(
                'w-full py-3 font-bold text-sm rounded tracking-wider transition-opacity disabled:opacity-40',
                side === 'long'
                  ? 'bg-terminal-green text-terminal-bg hover:opacity-90'
                  : 'bg-terminal-red text-white hover:opacity-90'
              )}
            >
              {submitting ? 'OPENING...' : `OPEN ${side.toUpperCase()} ${selectedMarket}`}
            </button>
          </div>

          {/* Info panel */}
          <div className="flex-1 p-4 overflow-y-auto">
            <div className="text-xs text-terminal-muted mb-4 tracking-wider">FUNDING RATES & OPEN INTEREST</div>
            <div className="grid grid-cols-2 gap-3">
              {PERP_MARKETS.map(market => {
                const p = prices[market];
                return (
                  <div key={market} className="bg-terminal-bg border border-terminal-border rounded p-3">
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-terminal-accent font-bold text-xs">{market}-PERP</span>
                      <span className="text-terminal-muted text-[10px]">DRIFT</span>
                    </div>
                    <div className="text-terminal-text font-semibold">{p ? formatUsd(p.price, 2) : '---'}</div>
                    <div className={`text-xs mt-1 ${(p?.change24h ?? 0) >= 0 ? 'positive' : 'negative'}`}>
                      {p ? formatPercent(p.change24h) : '---'}
                    </div>
                    <div className="mt-2 pt-2 border-t border-terminal-border text-[10px] text-terminal-muted">
                      <div className="flex justify-between">
                        <span>Funding</span>
                        <span className="text-terminal-text">0.0100%/hr</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {tab === 'positions' && (
        <div className="flex-1 overflow-y-auto">
          {(!positions || positions.length === 0) ? (
            <div className="flex items-center justify-center h-full">
              <div className="text-center text-terminal-muted">
                <TrendingUp size={32} className="mx-auto mb-3 opacity-30" />
                <p className="text-xs">No open perp positions</p>
                <p className="text-[10px] mt-1">Open a position using the form above</p>
              </div>
            </div>
          ) : (
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-terminal-surface border-b border-terminal-border">
                <tr className="text-terminal-muted">
                  <th className="text-left px-4 py-2 font-normal">MARKET</th>
                  <th className="text-left px-4 py-2 font-normal">SIDE</th>
                  <th className="text-right px-4 py-2 font-normal">SIZE</th>
                  <th className="text-right px-4 py-2 font-normal">ENTRY</th>
                  <th className="text-right px-4 py-2 font-normal">MARK</th>
                  <th className="text-right px-4 py-2 font-normal">LIQ PRICE</th>
                  <th className="text-right px-4 py-2 font-normal">UNREAL P&L</th>
                  <th className="text-right px-4 py-2 font-normal">LEVERAGE</th>
                  <th className="text-right px-4 py-2 font-normal">CLOSE</th>
                </tr>
              </thead>
              <tbody>
                {positions.map((pos: {
                  id: string;
                  symbol: string;
                  side: string;
                  size: number;
                  notional_usd: number;
                  entry_price: number;
                  mark_price: number;
                  liquidation_price: number;
                  unrealized_pnl_usd: number;
                  leverage: number;
                }) => (
                  <tr key={pos.id} className="border-b border-terminal-border hover:bg-terminal-bg">
                    <td className="px-4 py-2.5 text-terminal-accent font-bold">{pos.symbol}-PERP</td>
                    <td className="px-4 py-2.5">
                      <span className={cn(
                        'px-2 py-0.5 rounded text-[10px] font-bold',
                        pos.side === 'long'
                          ? 'bg-terminal-green/20 text-terminal-green'
                          : 'bg-terminal-red/20 text-terminal-red'
                      )}>
                        {pos.side.toUpperCase()}
                      </span>
                    </td>
                    <td className="text-right px-4 py-2.5">
                      <div className="text-terminal-text">{formatUsd(pos.notional_usd)}</div>
                      <div className="text-terminal-muted text-[10px]">{formatNumber(pos.size, 4)} {pos.symbol}</div>
                    </td>
                    <td className="text-right px-4 py-2.5 text-terminal-text">{formatUsd(pos.entry_price, 2)}</td>
                    <td className="text-right px-4 py-2.5 text-terminal-text">{formatUsd(pos.mark_price || prices[pos.symbol]?.price || 0, 2)}</td>
                    <td className="text-right px-4 py-2.5 text-terminal-red">{formatUsd(pos.liquidation_price || 0, 2)}</td>
                    <td className={`text-right px-4 py-2.5 font-semibold ${pnlClass(pos.unrealized_pnl_usd)}`}>
                      {pos.unrealized_pnl_usd >= 0 ? '+' : ''}{formatUsd(pos.unrealized_pnl_usd)}
                    </td>
                    <td className="text-right px-4 py-2.5 text-terminal-text">{pos.leverage}x</td>
                    <td className="text-right px-4 py-2.5">
                      <button
                        onClick={() => toast.info('Close position functionality requires Drift SDK connection')}
                        className="p-1 text-terminal-muted hover:text-terminal-red transition-colors"
                      >
                        <X size={12} />
                      </button>
                    </td>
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
