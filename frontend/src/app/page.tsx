'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { walletApi } from '@/lib/api';
import { useSolwenStore } from '@/lib/store';
import { wsClient } from '@/lib/websocket';
import { TopBar } from '@/components/terminal/TopBar';
import { MarketTicker } from '@/components/terminal/MarketTicker';
import { SideNav } from '@/components/terminal/SideNav';
import { PortfolioPanel } from '@/components/portfolio/PortfolioPanel';
import { TradingPanel } from '@/components/trading/TradingPanel';
import { PerpPanel } from '@/components/trading/PerpPanel';
import { RiskPanel } from '@/components/risk/RiskPanel';
import { AgentConsole } from '@/components/agent/AgentConsole';
import { AgentLogs } from '@/components/agent/AgentLogs';
import { WalletSetup } from '@/components/wallet/WalletSetup';
import { StatusBar } from '@/components/terminal/StatusBar';

export default function SolwenTerminal() {
  const { activeWalletId, setActiveWalletId, activePanel, setPrices } = useSolwenStore();
  const [showWalletSetup, setShowWalletSetup] = useState(false);

  const { data: wallets } = useQuery({
    queryKey: ['wallets'],
    queryFn: walletApi.list,
    refetchInterval: 30000,
  });

  useEffect(() => {
    if (wallets?.length > 0 && !activeWalletId) {
      setActiveWalletId(wallets[0].id);
    }
    if (wallets?.length === 0) {
      setShowWalletSetup(true);
    }
  }, [wallets, activeWalletId, setActiveWalletId]);

  useEffect(() => {
    wsClient.connect(activeWalletId ?? undefined);

    const unsub = wsClient.on('market_prices', (prices) => {
      if (Array.isArray(prices)) setPrices(prices as Parameters<typeof setPrices>[0]);
    });

    return () => {
      unsub();
      wsClient.disconnect();
    };
  }, [activeWalletId, setPrices]);

  if (!activeWalletId && !showWalletSetup) {
    return (
      <div className="flex items-center justify-center h-screen bg-terminal-bg">
        <div className="text-center">
          <div className="text-terminal-accent font-mono text-2xl mb-4 terminal-glow">SOLWEN</div>
          <div className="text-terminal-muted text-sm">Initializing...</div>
        </div>
      </div>
    );
  }

  if (showWalletSetup || !activeWalletId) {
    return (
      <div className="h-screen bg-terminal-bg flex items-center justify-center">
        <WalletSetup onComplete={(id) => {
          setActiveWalletId(id);
          setShowWalletSetup(false);
        }} />
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-terminal-bg overflow-hidden font-mono">
      {/* Top Bar */}
      <TopBar
        wallets={wallets || []}
        activeWalletId={activeWalletId}
        onWalletChange={setActiveWalletId}
        onAddWallet={() => setShowWalletSetup(true)}
      />

      {/* Market Ticker */}
      <MarketTicker />

      {/* Main Layout */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left: Navigation */}
        <SideNav />

        {/* Center: Main Panels */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Main content area - split top/bottom */}
          <div className="flex-1 flex overflow-hidden">
            {/* Primary panel (left of center) */}
            <div className="flex-1 overflow-hidden border-r border-terminal-border">
              {activePanel === 'portfolio' && <PortfolioPanel walletId={activeWalletId} />}
              {activePanel === 'trading' && <TradingPanel walletId={activeWalletId} />}
              {activePanel === 'perp' && <PerpPanel walletId={activeWalletId} />}
              {activePanel === 'risk' && <RiskPanel walletId={activeWalletId} />}
              {activePanel === 'agent' && <AgentConsole walletId={activeWalletId} />}
            </div>

            {/* Right side: Agent logs + mini portfolio */}
            <div className="w-80 flex flex-col overflow-hidden border-l border-terminal-border">
              <AgentLogs walletId={activeWalletId} />
            </div>
          </div>
        </div>
      </div>

      {/* Status Bar */}
      <StatusBar walletId={activeWalletId} />
    </div>
  );
}
