'use client';

import { useState } from 'react';
import { Activity, ChevronDown, Plus, Zap, Shield } from 'lucide-react';
import { useSolwenStore, Wallet } from '@/lib/store';
import { formatUsd, formatAddress } from '@/lib/utils';
import { cn } from '@/lib/utils';

interface TopBarProps {
  wallets: Wallet[];
  activeWalletId: string;
  onWalletChange: (id: string) => void;
  onAddWallet: () => void;
}

export function TopBar({ wallets, activeWalletId, onWalletChange, onAddWallet }: TopBarProps) {
  const [showDropdown, setShowDropdown] = useState(false);
  const { killSwitchActive, isAgentRunning } = useSolwenStore();

  const activeWallet = wallets.find(w => w.id === activeWalletId);

  return (
    <div className="h-10 flex items-center justify-between px-4 bg-terminal-surface border-b border-terminal-border flex-shrink-0">
      {/* Logo */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 relative">
            <div className="absolute inset-0 border-2 border-terminal-accent rotate-45 rounded-sm" />
            <div className="absolute inset-1 bg-terminal-accent rotate-45 rounded-sm opacity-30" />
          </div>
          <span className="text-terminal-accent font-bold text-sm tracking-widest terminal-glow">
            SOLWEN
          </span>
        </div>
        <span className="text-terminal-border text-xs">|</span>
        <span className="text-terminal-muted text-xs tracking-wider">AUTONOMOUS AI TRADING</span>
      </div>

      {/* Center: Wallet Selector */}
      <div className="relative">
        <button
          onClick={() => setShowDropdown(!showDropdown)}
          className="flex items-center gap-2 px-3 py-1.5 bg-terminal-bg border border-terminal-border rounded text-xs hover:border-terminal-accent transition-colors"
        >
          <div className="status-dot active" />
          <span className="text-terminal-text">{activeWallet?.name || 'Select Wallet'}</span>
          <span className="text-terminal-muted">
            {activeWallet?.public_key && formatAddress(activeWallet.public_key, 4)}
          </span>
          <span className="text-terminal-accent font-bold">
            {formatUsd(activeWallet?.total_value_usd ?? 0)}
          </span>
          <ChevronDown size={12} className="text-terminal-muted" />
        </button>

        {showDropdown && (
          <div className="absolute top-full left-0 mt-1 w-64 bg-terminal-surface border border-terminal-border rounded z-50">
            {wallets.map(wallet => (
              <button
                key={wallet.id}
                onClick={() => { onWalletChange(wallet.id); setShowDropdown(false); }}
                className={cn(
                  'w-full text-left px-3 py-2 text-xs hover:bg-terminal-bg transition-colors flex justify-between items-center',
                  wallet.id === activeWalletId && 'bg-terminal-bg border-l-2 border-terminal-accent'
                )}
              >
                <div>
                  <div className="text-terminal-text">{wallet.name}</div>
                  <div className="text-terminal-muted">{formatAddress(wallet.public_key, 6)}</div>
                </div>
                <div className="text-terminal-accent">{formatUsd(wallet.total_value_usd)}</div>
              </button>
            ))}
            <button
              onClick={() => { onAddWallet(); setShowDropdown(false); }}
              className="w-full text-left px-3 py-2 text-xs text-terminal-muted hover:text-terminal-accent hover:bg-terminal-bg transition-colors flex items-center gap-2 border-t border-terminal-border"
            >
              <Plus size={12} />
              Add Wallet
            </button>
          </div>
        )}
      </div>

      {/* Right: Status indicators */}
      <div className="flex items-center gap-4">
        {isAgentRunning && (
          <div className="flex items-center gap-1.5 text-xs text-terminal-accent">
            <Zap size={12} className="animate-pulse" />
            <span>AGENT ACTIVE</span>
          </div>
        )}

        {killSwitchActive && (
          <div className="flex items-center gap-1.5 text-xs text-terminal-red animate-pulse">
            <Shield size={12} />
            <span>KILL SWITCH</span>
          </div>
        )}

        <div className="flex items-center gap-1.5 text-xs text-terminal-muted">
          <Activity size={12} className="text-terminal-green" />
          <span className="text-terminal-green">LIVE</span>
        </div>

        <div className="text-terminal-muted text-xs">
          {new Date().toUTCString().slice(17, 25)} UTC
        </div>
      </div>
    </div>
  );
}
