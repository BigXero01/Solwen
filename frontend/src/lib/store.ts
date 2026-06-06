import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface MarketPrice {
  symbol: string;
  price: number;
  change24h: number;
  change7d: number;
  volume24h: number;
  updatedAt: string;
}

export interface Wallet {
  id: string;
  name: string;
  public_key: string;
  is_active: boolean;
  total_value_usd: number;
  created_at: string;
}

interface SolwenStore {
  // Active wallet
  activeWalletId: string | null;
  setActiveWalletId: (id: string | null) => void;

  // Market data
  prices: Record<string, MarketPrice>;
  setPrices: (prices: MarketPrice[]) => void;
  updatePrice: (price: MarketPrice) => void;

  // Active panel
  activePanel: 'portfolio' | 'trading' | 'perp' | 'risk' | 'agent';
  setActivePanel: (panel: SolwenStore['activePanel']) => void;

  // Agent command history
  commandHistory: string[];
  addCommandToHistory: (cmd: string) => void;

  // UI state
  isAgentRunning: boolean;
  setIsAgentRunning: (running: boolean) => void;

  killSwitchActive: boolean;
  setKillSwitchActive: (active: boolean) => void;
}

export const useSolwenStore = create<SolwenStore>()(
  persist(
    (set) => ({
      activeWalletId: null,
      setActiveWalletId: (id) => set({ activeWalletId: id }),

      prices: {},
      setPrices: (pricesList) => {
        const map: Record<string, MarketPrice> = {};
        for (const p of pricesList) map[p.symbol] = p;
        set({ prices: map });
      },
      updatePrice: (price) => set(state => ({
        prices: { ...state.prices, [price.symbol]: price },
      })),

      activePanel: 'portfolio',
      setActivePanel: (panel) => set({ activePanel: panel }),

      commandHistory: [],
      addCommandToHistory: (cmd) => set(state => ({
        commandHistory: [cmd, ...state.commandHistory.slice(0, 49)],
      })),

      isAgentRunning: false,
      setIsAgentRunning: (running) => set({ isAgentRunning: running }),

      killSwitchActive: false,
      setKillSwitchActive: (active) => set({ killSwitchActive: active }),
    }),
    {
      name: 'solwen-store',
      partialize: (state) => ({
        activeWalletId: state.activeWalletId,
        commandHistory: state.commandHistory,
        activePanel: state.activePanel,
      }),
    }
  )
);
