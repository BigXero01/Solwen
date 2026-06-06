'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { tradingApi, marketApi } from '@/lib/api';
import { useSolwenStore } from '@/lib/store';
import { formatUsd, formatNumber } from '@/lib/utils';
import { ArrowLeftRight, TrendingUp, TrendingDown, Clock, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

const TOKENS = ['SOL', 'USDC', 'JUP', 'JTO', 'RAY', 'RENDER', 'HNT', 'GRASS', 'ONDO', 'SYRUP'];

interface TradingPanelProps {
  walletId: string;
}

export function TradingPanel({ walletId }: TradingPanelProps) {
  const queryClient = useQueryClient();
  const { prices } = useSolwenStore();
  const [inputSymbol, setInputSymbol] = useState('USDC');
  const [outputSymbol, setOutputSymbol] = useState('SOL');
  const [inputAmount, setInputAmount] = useState('');
  const [slippageBps, setSlippageBps] = useState(50);
  const [tab, setTab] = useState<'trade' | 'history'>('trade');

  const { data: quote, isLoading: quotingLoading } = useQuery({
    queryKey: ['quote', inputSymbol, outputSymbol, inputAmount, slippageBps],
    queryFn: () => tradingApi.quote({
      inputSymbol,
      outputSymbol,
      inputAmount: parseFloat(inputAmount),
      slippageBps,
    }),
    enabled: !!inputAmount && parseFloat(inputAmount) > 0,
    staleTime: 5000,
  });

  const { data: history } = useQuery({
    queryKey: ['trade-history', walletId],
    queryFn: () => tradingApi.history(walletId, 50),
    refetchInterval: 15000,
    enabled: !!walletId && tab === 'history',
  });

  const tradeMutation = useMutation({
    mutationFn: () => tradingApi.spotTrade({
      walletId,
      inputSymbol,
      outputSymbol,
      inputAmountUi: parseFloat(inputAmount),
      slippageBps,
    }),
    onSuccess: (data) => {
      toast.success(`Swap executed: ${data.inputAmount} ${data.inputSymbol} → ${data.outputAmount.toFixed(4)} ${data.outputSymbol}`);
      queryClient.invalidateQueries({ queryKey: ['portfolio', walletId] });
      queryClient.invalidateQueries({ queryKey: ['trade-history', walletId] });
      setInputAmount('');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Trade failed'),
  });

  const swapPair = () => {
    setInputSymbol(outputSymbol);
    setOutputSymbol(inputSymbol);
    setInputAmount('');
  };

  const inputPrice = prices[inputSymbol]?.price ?? 0;
  const inputValueUsd = parseFloat(inputAmount || '0') * inputPrice;

  const SLIPPAGE_PRESETS = [10, 50, 100, 300];

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="panel-header justify-between">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 bg-terminal-green rounded-full" />
          SPOT TRADING — JUPITER
        </div>
        <div className="flex gap-4">
          <button onClick={() => setTab('trade')} className={cn('text-xs', tab === 'trade' ? 'text-terminal-accent' : 'text-terminal-muted hover:text-terminal-text')}>
            TRADE
          </button>
          <button onClick={() => setTab('history')} className={cn('text-xs', tab === 'history' ? 'text-terminal-accent' : 'text-terminal-muted hover:text-terminal-text')}>
            HISTORY
          </button>
        </div>
      </div>

      {tab === 'trade' && (
        <div className="flex flex-1 overflow-hidden">
          {/* Trade Form */}
          <div className="w-80 p-4 border-r border-terminal-border flex flex-col gap-4 flex-shrink-0">
            {/* Input token */}
            <div className="bg-terminal-bg border border-terminal-border rounded p-3">
              <div className="flex justify-between items-center mb-2">
                <span className="text-xs text-terminal-muted">FROM</span>
                <span className="text-xs text-terminal-muted">${inputValueUsd.toFixed(2)}</span>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={inputSymbol}
                  onChange={e => setInputSymbol(e.target.value)}
                  className="bg-transparent text-terminal-accent font-bold text-sm outline-none cursor-pointer"
                >
                  {TOKENS.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
                <input
                  type="number"
                  value={inputAmount}
                  onChange={e => setInputAmount(e.target.value)}
                  placeholder="0.00"
                  className="flex-1 bg-transparent text-right text-terminal-text text-lg outline-none"
                />
              </div>
              <div className="text-xs text-terminal-muted mt-1">
                Price: {formatUsd(inputPrice, 4)}
              </div>
            </div>

            {/* Swap button */}
            <div className="flex justify-center">
              <button
                onClick={swapPair}
                className="p-2 bg-terminal-bg border border-terminal-border rounded-full hover:border-terminal-accent hover:text-terminal-accent text-terminal-muted transition-colors"
              >
                <ArrowLeftRight size={14} />
              </button>
            </div>

            {/* Output token */}
            <div className="bg-terminal-bg border border-terminal-border rounded p-3">
              <div className="flex justify-between items-center mb-2">
                <span className="text-xs text-terminal-muted">TO</span>
                <span className="text-xs text-terminal-muted">
                  {quote ? formatUsd(quote.outputAmount * (prices[outputSymbol]?.price ?? 0)) : '---'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={outputSymbol}
                  onChange={e => setOutputSymbol(e.target.value)}
                  className="bg-transparent text-terminal-green font-bold text-sm outline-none cursor-pointer"
                >
                  {TOKENS.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
                <div className="flex-1 text-right text-terminal-text text-lg">
                  {quotingLoading ? '...' : quote ? formatNumber(quote.outputAmount, 6) : '0.00'}
                </div>
              </div>
            </div>

            {/* Quote details */}
            {quote && (
              <div className="bg-terminal-bg border border-terminal-dim rounded p-3 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-terminal-muted">Price Impact</span>
                  <span className={quote.priceImpact > 1 ? 'text-terminal-red' : 'text-terminal-text'}>
                    {(quote.priceImpact * 100).toFixed(4)}%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-terminal-muted">Route</span>
                  <span className="text-terminal-text truncate max-w-32">{quote.route}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-terminal-muted">Slippage</span>
                  <span className="text-terminal-text">{(slippageBps / 100).toFixed(2)}%</span>
                </div>
              </div>
            )}

            {/* Slippage */}
            <div>
              <div className="text-xs text-terminal-muted mb-2">SLIPPAGE TOLERANCE</div>
              <div className="flex gap-2">
                {SLIPPAGE_PRESETS.map(bps => (
                  <button
                    key={bps}
                    onClick={() => setSlippageBps(bps)}
                    className={cn(
                      'flex-1 py-1 text-xs rounded border transition-colors',
                      slippageBps === bps
                        ? 'border-terminal-accent text-terminal-accent'
                        : 'border-terminal-border text-terminal-muted hover:border-terminal-muted'
                    )}
                  >
                    {(bps / 100).toFixed(2)}%
                  </button>
                ))}
              </div>
            </div>

            {/* Execute */}
            <button
              onClick={() => tradeMutation.mutate()}
              disabled={!inputAmount || parseFloat(inputAmount) <= 0 || tradeMutation.isPending}
              className="w-full py-3 bg-terminal-green text-terminal-bg font-bold text-sm rounded hover:opacity-90 disabled:opacity-40 transition-opacity tracking-wider"
            >
              {tradeMutation.isPending ? 'EXECUTING...' : `SWAP ${inputSymbol} → ${outputSymbol}`}
            </button>
          </div>

          {/* Market prices */}
          <div className="flex-1 overflow-y-auto p-4">
            <div className="text-xs text-terminal-muted mb-3 tracking-wider">MARKET OVERVIEW</div>
            <div className="grid grid-cols-2 gap-2">
              {TOKENS.map(symbol => {
                const price = prices[symbol];
                return (
                  <div
                    key={symbol}
                    onClick={() => { setOutputSymbol(symbol); setInputSymbol('USDC'); }}
                    className="p-3 bg-terminal-bg border border-terminal-border rounded cursor-pointer hover:border-terminal-accent transition-colors"
                  >
                    <div className="flex justify-between items-center">
                      <span className="text-terminal-accent font-bold text-xs">{symbol}</span>
                      {price?.change24h !== undefined && (
                        price.change24h >= 0
                          ? <TrendingUp size={10} className="text-terminal-green" />
                          : <TrendingDown size={10} className="text-terminal-red" />
                      )}
                    </div>
                    <div className="text-terminal-text font-semibold mt-1">
                      {price ? formatUsd(price.price, symbol === 'USDC' ? 4 : 4) : '---'}
                    </div>
                    <div className={`text-xs mt-0.5 ${(price?.change24h ?? 0) >= 0 ? 'positive' : 'negative'}`}>
                      {price ? `${price.change24h >= 0 ? '+' : ''}${price.change24h.toFixed(2)}%` : ''}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {tab === 'history' && (
        <div className="flex-1 overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-terminal-surface border-b border-terminal-border">
              <tr className="text-terminal-muted">
                <th className="text-left px-4 py-2 font-normal">TIME</th>
                <th className="text-left px-4 py-2 font-normal">TYPE</th>
                <th className="text-left px-4 py-2 font-normal">PAIR</th>
                <th className="text-right px-4 py-2 font-normal">AMOUNT</th>
                <th className="text-right px-4 py-2 font-normal">VALUE</th>
                <th className="text-right px-4 py-2 font-normal">STATUS</th>
                <th className="text-right px-4 py-2 font-normal">TX</th>
              </tr>
            </thead>
            <tbody>
              {(history || []).map((trade: {
                id: string;
                executed_at: string;
                trade_type: string;
                symbol: string;
                side: string;
                amount: number;
                value_usd: number;
                status: string;
                tx_signature?: string;
                agent_triggered: boolean;
              }) => (
                <tr key={trade.id} className="border-b border-terminal-border hover:bg-terminal-bg">
                  <td className="px-4 py-2 text-terminal-muted">
                    <div className="flex items-center gap-1">
                      <Clock size={10} />
                      {new Date(trade.executed_at).toLocaleTimeString('en-US', { hour12: false })}
                    </div>
                  </td>
                  <td className="px-4 py-2">
                    <span className={cn(
                      'px-1.5 py-0.5 rounded text-[10px] font-bold',
                      trade.trade_type === 'spot_buy' ? 'bg-terminal-green/20 text-terminal-green' : 'bg-terminal-red/20 text-terminal-red'
                    )}>
                      {trade.trade_type.replace('_', ' ').toUpperCase()}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-terminal-text">{trade.symbol}</td>
                  <td className="px-4 py-2 text-right text-terminal-text">{formatNumber(trade.amount, 4)}</td>
                  <td className="px-4 py-2 text-right text-terminal-text">{formatUsd(trade.value_usd)}</td>
                  <td className="px-4 py-2 text-right">
                    <span className={cn(
                      'text-[10px]',
                      trade.status === 'confirmed' ? 'text-terminal-green' : 'text-terminal-yellow'
                    )}>
                      {trade.status.toUpperCase()}
                    </span>
                    {trade.agent_triggered && <span className="ml-1 text-terminal-accent text-[9px]">AI</span>}
                  </td>
                  <td className="px-4 py-2 text-right">
                    {trade.tx_signature && (
                      <a
                        href={`https://solscan.io/tx/${trade.tx_signature}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-terminal-muted hover:text-terminal-accent transition-colors"
                      >
                        <ExternalLink size={10} />
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {(!history || history.length === 0) && (
            <div className="text-center py-8 text-terminal-muted text-xs">No trade history</div>
          )}
        </div>
      )}
    </div>
  );
}
