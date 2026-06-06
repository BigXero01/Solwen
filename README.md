# SOLWEN — Autonomous AI Trading Platform for Solana

```
███████╗ ██████╗ ██╗     ██╗    ██╗███████╗███╗   ██╗
██╔════╝██╔═══██╗██║     ██║    ██║██╔════╝████╗  ██║
███████╗██║   ██║██║     ██║ █╗ ██║█████╗  ██╔██╗ ██║
╚════██║██║   ██║██║     ██║███╗██║██╔══╝  ██║╚██╗██║
███████║╚██████╔╝███████╗╚███╔███╔╝███████╗██║ ╚████║
╚══════╝ ╚═════╝ ╚══════╝ ╚══╝╚══╝ ╚══════╝╚═╝  ╚═══╝
```

**Institutional-grade autonomous AI trading and portfolio management for Solana DeFi**

---

## Features

- **AI Agent (Claude-powered)** — Natural language commands → executed trades
- **Jupiter Integration** — Spot trading with best-route swaps across all DEXs
- **Drift Protocol** — Perpetual futures with long/short positions up to 5x leverage
- **Helius RPC** — Real-time Solana blockchain data and wallet monitoring
- **Risk Engine** — Drawdown limits, daily loss caps, kill switch, auto stop-loss
- **Portfolio Management** — Real-time P&L, equity curve, allocation tracking
- **Auto-Compounding** — Automated reinvestment of realized profits
- **Bloomberg Terminal UI** — Professional institutional-grade interface

## Supported Assets

SOL · USDC · JUP · JTO · RAY · RENDER · HNT · GRASS · ONDO · SYRUP

---

## Quick Start

### Prerequisites
- Node.js 20+
- PostgreSQL 16+
- API Keys: Helius, Anthropic

### 1. Environment Setup

```bash
cp .env.example .env
# Fill in your API keys in .env
```

### 2. Database Setup

```bash
# Start PostgreSQL
docker-compose up -d postgres

# Run migrations
psql postgresql://solwen:password@localhost:5432/solwen_db -f database/migrations/001_initial_schema.sql
```

### 3. Install & Run

```bash
# Install all dependencies
npm run install:all

# Start backend + frontend in development
npm run dev
```

**Frontend:** http://localhost:3000  
**Backend API:** http://localhost:3001  
**Health check:** http://localhost:3001/health

### 4. Docker (Full Stack)

```bash
docker-compose up -d
```

---

## Architecture

```
solwen/
├── frontend/           # Next.js 15 + React 19 + TailwindCSS
│   └── src/
│       ├── app/        # Next.js App Router
│       ├── components/ # Terminal UI panels
│       ├── lib/        # API client, WebSocket, Zustand store
│       └── types/      # TypeScript types
│
├── backend/            # Node.js + Express + TypeScript
│   └── src/
│       ├── agents/     # AI agent (Solwen) + scheduler
│       ├── blockchain/ # Solana, Jupiter, Drift, Helius
│       ├── risk/       # Risk engine
│       ├── routes/     # REST API endpoints
│       └── services/   # Portfolio, market data, WebSocket
│
├── database/
│   └── migrations/     # PostgreSQL schema
│
└── docker-compose.yml  # Full stack deployment
```

---

## API Reference

### Wallets
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/wallets/generate` | Generate new wallet |
| POST | `/api/wallets/import/seed` | Import from seed phrase |
| POST | `/api/wallets/import/key` | Import from private key |
| GET | `/api/wallets` | List all wallets |
| GET | `/api/wallets/:id` | Get wallet details |
| GET | `/api/wallets/:id/balances` | Get token balances |

### Portfolio
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/portfolio/:walletId` | Full portfolio summary |
| GET | `/api/portfolio/:walletId/positions` | Token positions |
| GET | `/api/portfolio/:walletId/equity` | Equity curve data |
| GET | `/api/portfolio/:walletId/pnl` | P&L summary |

### Trading
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/trading/quote` | Get swap quote |
| POST | `/api/trading/spot` | Execute spot trade |
| GET | `/api/trading/history/:walletId` | Trade history |
| GET | `/api/trading/perp/:walletId` | Perp positions |

### AI Agent
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/agent/command` | Process NL command |
| POST | `/api/agent/analyze/:walletId` | Market analysis |
| GET | `/api/agent/logs/:walletId` | Agent activity logs |
| GET | `/api/agent/status` | Agent status |

### Risk
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/risk/metrics/:walletId` | Live risk metrics |
| GET | `/api/risk/settings/:walletId` | Risk parameters |
| PUT | `/api/risk/settings/:walletId` | Update risk settings |
| POST | `/api/risk/kill-switch/:walletId` | Toggle kill switch |
| GET | `/api/risk/report/:walletId` | Full risk report |

---

## AI Agent Commands

The Solwen agent understands natural language:

```
> Buy $500 of JUP
> Open 2x SOL long with $1000 collateral
> Rebalance my portfolio to 50% SOL, 30% JUP, 20% USDC
> Show me the risk report
> What's the best opportunity right now?
> Set a stop loss on all perp positions at 5%
> Close my SOL long position
> What is my daily P&L?
> Enable kill switch
```

---

## Risk Management

Default risk parameters (configurable per wallet):
- **Max Daily Loss:** 5%
- **Max Drawdown:** 15%
- **Max Position Size:** 20% of portfolio
- **Max Leverage:** 5x
- **Max Concentration:** 30% in single asset
- **Auto Stop Loss:** 5%
- **Auto Take Profit:** 10%

The **Kill Switch** immediately halts all trading activity and can be activated:
1. Manually via the Risk panel
2. Via the AI agent command
3. Automatically when risk limits are breached

---

## Environment Variables

```env
# Database
DATABASE_URL=postgresql://solwen:password@localhost:5432/solwen_db

# Helius (get key at helius.xyz)
HELIUS_API_KEY=your_key
HELIUS_RPC_URL=https://mainnet.helius-rpc.com/?api-key=your_key

# Anthropic (for AI agent)
ANTHROPIC_API_KEY=your_key
AI_MODEL=claude-opus-4-8

# Security
JWT_SECRET=change_in_production
ENCRYPTION_KEY=32_byte_key_change_in_production

# Risk Defaults
MAX_DAILY_LOSS_PERCENT=5
MAX_DRAWDOWN_PERCENT=15
MAX_LEVERAGE=5
```

---

## Security

- Private keys encrypted with AES-256-GCM at rest
- Rate limiting on all API endpoints
- Kill switch prevents trading during risk events
- Seed phrase export disabled in production
- Input validation on all endpoints

---

## Roadmap

- [ ] Multi-wallet portfolio aggregation
- [ ] Backtesting engine
- [ ] Advanced TA indicators (RSI, MACD, Bollinger Bands)
- [ ] Telegram/Discord notifications
- [ ] Mobile app
- [ ] More DEX integrations (Orca, Raydium)
- [ ] Options trading
- [ ] Copy trading

---

*Built with Claude AI · Solana · Jupiter · Drift Protocol · Helius*
