import axios from 'axios';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export const api = axios.create({
  baseURL: `${API_URL}/api`,
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.response.use(
  r => r,
  err => {
    const msg = err.response?.data?.error || err.message || 'Request failed';
    return Promise.reject(new Error(msg));
  }
);

// Wallet
export const walletApi = {
  list: () => api.get('/wallets').then(r => r.data),
  get: (id: string) => api.get(`/wallets/${id}`).then(r => r.data),
  generate: (name: string) => api.post('/wallets/generate', { name }).then(r => r.data),
  importSeed: (name: string, seedPhrase: string) =>
    api.post('/wallets/import/seed', { name, seedPhrase }).then(r => r.data),
  importKey: (name: string, privateKey: string) =>
    api.post('/wallets/import/key', { name, privateKey }).then(r => r.data),
  getBalances: (id: string) => api.get(`/wallets/${id}/balances`).then(r => r.data),
  delete: (id: string) => api.delete(`/wallets/${id}`).then(r => r.data),
};

// Portfolio
export const portfolioApi = {
  get: (walletId: string) => api.get(`/portfolio/${walletId}`).then(r => r.data),
  positions: (walletId: string) => api.get(`/portfolio/${walletId}/positions`).then(r => r.data),
  equity: (walletId: string, days = 30) =>
    api.get(`/portfolio/${walletId}/equity?days=${days}`).then(r => r.data),
  perp: (walletId: string) => api.get(`/portfolio/${walletId}/perp`).then(r => r.data),
  pnl: (walletId: string) => api.get(`/portfolio/${walletId}/pnl`).then(r => r.data),
  compound: (walletId: string, profitUsd: number) =>
    api.post(`/portfolio/${walletId}/compound`, { profitUsd }).then(r => r.data),
};

// Trading
export const tradingApi = {
  quote: (params: { inputSymbol: string; outputSymbol: string; inputAmount: number; slippageBps?: number }) =>
    api.post('/trading/quote', params).then(r => r.data),
  spotTrade: (params: {
    walletId: string; inputSymbol: string; outputSymbol: string;
    inputAmountUi: number; slippageBps?: number;
  }) => api.post('/trading/spot', params).then(r => r.data),
  history: (walletId: string, limit = 50) =>
    api.get(`/trading/history/${walletId}?limit=${limit}`).then(r => r.data),
  orders: (walletId: string) => api.get(`/trading/orders/${walletId}`).then(r => r.data),
  perpPositions: (walletId: string) => api.get(`/trading/perp/${walletId}`).then(r => r.data),
  cancelOrder: (orderId: string) => api.delete(`/trading/orders/${orderId}`).then(r => r.data),
};

// Market
export const marketApi = {
  prices: () => api.get('/market/prices').then(r => r.data),
  price: (symbol: string) => api.get(`/market/prices/${symbol}`).then(r => r.data),
  tokens: () => api.get('/market/tokens').then(r => r.data),
  history: (symbol: string, limit = 168) =>
    api.get(`/market/history/${symbol}?limit=${limit}`).then(r => r.data),
};

// Agent
export const agentApi = {
  command: (walletId: string, command: string) =>
    api.post('/agent/command', { walletId, command }).then(r => r.data),
  logs: (walletId: string, limit = 100, logType?: string) => {
    const params = new URLSearchParams({ limit: limit.toString() });
    if (logType) params.set('logType', logType);
    return api.get(`/agent/logs/${walletId}?${params}`).then(r => r.data);
  },
  analyze: (walletId: string) => api.post(`/agent/analyze/${walletId}`).then(r => r.data),
  status: () => api.get('/agent/status').then(r => r.data),
};

// Risk
export const riskApi = {
  metrics: (walletId: string) => api.get(`/risk/metrics/${walletId}`).then(r => r.data),
  settings: (walletId: string) => api.get(`/risk/settings/${walletId}`).then(r => r.data),
  updateSettings: (walletId: string, settings: Record<string, unknown>) =>
    api.put(`/risk/settings/${walletId}`, settings).then(r => r.data),
  toggleKillSwitch: (walletId: string, active: boolean, reason?: string) =>
    api.post(`/risk/kill-switch/${walletId}`, { active, reason }).then(r => r.data),
  events: (walletId: string, limit = 50) =>
    api.get(`/risk/events/${walletId}?limit=${limit}`).then(r => r.data),
  report: (walletId: string) => api.get(`/risk/report/${walletId}`).then(r => r.data),
};
