import { WebSocketServer, WebSocket } from 'ws';

interface WSClient {
  id: string;
  ws: WebSocket;
  walletId?: string;
  subscriptions: Set<string>;
}

export class WebSocketManager {
  private clients: Map<string, WSClient> = new Map();
  private wss: WebSocketServer;

  constructor(wss: WebSocketServer) {
    this.wss = wss;
    this.setup();
  }

  private setup(): void {
    this.wss.on('connection', (ws: WebSocket) => {
      const clientId = Math.random().toString(36).slice(2);
      const client: WSClient = { id: clientId, ws, subscriptions: new Set() };
      this.clients.set(clientId, client);

      ws.on('message', (data) => {
        try {
          const msg = JSON.parse(data.toString());
          this.handleMessage(clientId, msg);
        } catch {
          // ignore malformed messages
        }
      });

      ws.on('close', () => {
        this.clients.delete(clientId);
      });

      ws.on('error', () => {
        this.clients.delete(clientId);
      });

      this.send(clientId, 'connected', { clientId });
    });
  }

  private handleMessage(clientId: string, msg: { type: string; payload?: unknown }): void {
    const client = this.clients.get(clientId);
    if (!client) return;

    if (msg.type === 'subscribe' && typeof msg.payload === 'string') {
      client.subscriptions.add(msg.payload);
    } else if (msg.type === 'unsubscribe' && typeof msg.payload === 'string') {
      client.subscriptions.delete(msg.payload);
    } else if (msg.type === 'set_wallet' && typeof msg.payload === 'string') {
      client.walletId = msg.payload;
    }
  }

  send(clientId: string, type: string, payload: unknown): void {
    const client = this.clients.get(clientId);
    if (!client || client.ws.readyState !== WebSocket.OPEN) return;
    client.ws.send(JSON.stringify({ type, payload, timestamp: Date.now() }));
  }

  broadcast(type: string, payload: unknown, topic?: string): void {
    const msg = JSON.stringify({ type, payload, timestamp: Date.now() });
    for (const client of this.clients.values()) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      if (topic && !client.subscriptions.has(topic)) continue;
      client.ws.send(msg);
    }
  }

  broadcastToWallet(walletId: string, type: string, payload: unknown): void {
    const msg = JSON.stringify({ type, payload, timestamp: Date.now() });
    for (const client of this.clients.values()) {
      if (client.walletId === walletId && client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(msg);
      }
    }
  }

  getConnectedCount(): number {
    return this.clients.size;
  }
}
