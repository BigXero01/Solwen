import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import rateLimit from 'express-rate-limit';

import { db } from './db/client';
import { walletRoutes } from './routes/wallet';
import { tradingRoutes } from './routes/trading';
import { portfolioRoutes } from './routes/portfolio';
import { agentRoutes } from './routes/agent';
import { riskRoutes } from './routes/risk';
import { marketRoutes } from './routes/market';
import { WebSocketManager } from './services/websocket';
import { MarketDataService } from './services/marketData';
import { RiskEngine } from './risk/riskEngine';
import { AgentScheduler } from './agents/scheduler';
import { errorHandler } from './middleware/errorHandler';
import { requestLogger } from './middleware/logger';

const app = express();
const server = createServer(app);
const PORT = process.env.PORT || 3001;

// Security middleware
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({
  origin: process.env.NODE_ENV === 'production'
    ? ['https://solwen.app']
    : ['http://localhost:3000', 'http://127.0.0.1:3000'],
  credentials: true,
}));

app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
}));

app.use(express.json({ limit: '10mb' }));
app.use(requestLogger);

// Health check
app.get('/health', async (_req, res) => {
  const dbOk = await db.healthCheck();
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
    db: dbOk ? 'connected' : 'disconnected',
  });
});

// API Routes
app.use('/api/wallets', walletRoutes);
app.use('/api/trading', tradingRoutes);
app.use('/api/portfolio', portfolioRoutes);
app.use('/api/agent', agentRoutes);
app.use('/api/risk', riskRoutes);
app.use('/api/market', marketRoutes);

app.use(errorHandler);

// WebSocket server
const wss = new WebSocketServer({ server, path: '/ws' });
const wsManager = new WebSocketManager(wss);

// Background services
const marketDataService = new MarketDataService(wsManager);
const riskEngine = new RiskEngine(wsManager);
const agentScheduler = new AgentScheduler(wsManager, riskEngine);

async function start() {
  try {
    await db.connect();
    console.log('[DB] Connected to PostgreSQL');

    await marketDataService.start();
    await riskEngine.start();
    await agentScheduler.start();

    server.listen(PORT, () => {
      console.log(`[SOLWEN] Backend running on port ${PORT}`);
      console.log(`[WS] WebSocket server ready`);
    });
  } catch (err) {
    console.error('[FATAL] Startup failed:', err);
    process.exit(1);
  }
}

process.on('SIGTERM', async () => {
  console.log('[SIGTERM] Graceful shutdown...');
  await marketDataService.stop();
  await agentScheduler.stop();
  await db.disconnect();
  server.close(() => process.exit(0));
});

start();
