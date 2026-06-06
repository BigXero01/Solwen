'use client';

import { BarChart3, TrendingUp, TrendingDown, Shield, Bot, Layers } from 'lucide-react';
import { useSolwenStore } from '@/lib/store';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { id: 'portfolio', label: 'PORTFOLIO', icon: BarChart3, shortcut: 'F1' },
  { id: 'trading', label: 'SPOT TRADE', icon: TrendingUp, shortcut: 'F2' },
  { id: 'perp', label: 'PERPETUALS', icon: TrendingDown, shortcut: 'F3' },
  { id: 'risk', label: 'RISK MGR', icon: Shield, shortcut: 'F4' },
  { id: 'agent', label: 'AI AGENT', icon: Bot, shortcut: 'F5' },
] as const;

export function SideNav() {
  const { activePanel, setActivePanel } = useSolwenStore();

  return (
    <div className="w-16 flex flex-col bg-terminal-surface border-r border-terminal-border flex-shrink-0">
      {/* Logo mark */}
      <div className="h-8 flex items-center justify-center border-b border-terminal-border">
        <Layers size={16} className="text-terminal-accent" />
      </div>

      {/* Nav items */}
      <div className="flex-1 flex flex-col pt-2">
        {NAV_ITEMS.map(({ id, label, icon: Icon, shortcut }) => (
          <button
            key={id}
            onClick={() => setActivePanel(id)}
            className={cn(
              'group relative flex flex-col items-center justify-center py-3 px-1 transition-all duration-150',
              'hover:bg-terminal-bg',
              activePanel === id
                ? 'bg-terminal-bg border-r-2 border-terminal-accent text-terminal-accent'
                : 'text-terminal-muted hover:text-terminal-text'
            )}
            title={label}
          >
            <Icon size={16} className={cn(
              activePanel === id && 'terminal-glow'
            )} />
            <span className="text-[8px] font-bold mt-1 tracking-widest">{shortcut}</span>

            {/* Tooltip */}
            <div className="absolute left-full ml-2 px-2 py-1 bg-terminal-surface border border-terminal-border rounded text-xs whitespace-nowrap z-50 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
              {label}
            </div>
          </button>
        ))}
      </div>

      {/* Bottom */}
      <div className="p-2 border-t border-terminal-border">
        <div className="w-2 h-2 rounded-full bg-terminal-green mx-auto" style={{ boxShadow: '0 0 6px #00ff88' }} />
      </div>
    </div>
  );
}
