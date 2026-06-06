type WSHandler = (payload: unknown) => void;

class WebSocketClient {
  private ws: WebSocket | null = null;
  private handlers: Map<string, Set<WSHandler>> = new Map();
  private reconnectDelay = 1000;
  private maxReconnectDelay = 30000;
  private shouldConnect = false;
  private pingInterval: NodeJS.Timeout | null = null;

  connect(walletId?: string): void {
    if (typeof window === 'undefined') return;
    this.shouldConnect = true;
    this.createConnection(walletId);
  }

  private createConnection(walletId?: string): void {
    const wsUrl = process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:3001';
    try {
      this.ws = new WebSocket(`${wsUrl}/ws`);

      this.ws.onopen = () => {
        console.log('[WS] Connected');
        this.reconnectDelay = 1000;
        if (walletId) this.send('set_wallet', walletId);
        this.send('subscribe', 'market_prices');
        this.startPing();
      };

      this.ws.onmessage = (event) => {
        try {
          const { type, payload } = JSON.parse(event.data);
          const handlers = this.handlers.get(type);
          if (handlers) {
            handlers.forEach(h => h(payload));
          }
        } catch { /* ignore */ }
      };

      this.ws.onclose = () => {
        this.stopPing();
        if (this.shouldConnect) {
          setTimeout(() => this.createConnection(walletId), this.reconnectDelay);
          this.reconnectDelay = Math.min(this.reconnectDelay * 2, this.maxReconnectDelay);
        }
      };

      this.ws.onerror = () => {
        this.ws?.close();
      };
    } catch { /* ignore */ }
  }

  private startPing(): void {
    this.pingInterval = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, 30000);
  }

  private stopPing(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  send(type: string, payload: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, payload }));
    }
  }

  on(type: string, handler: WSHandler): () => void {
    if (!this.handlers.has(type)) {
      this.handlers.set(type, new Set());
    }
    this.handlers.get(type)!.add(handler);
    return () => {
      this.handlers.get(type)?.delete(handler);
    };
  }

  disconnect(): void {
    this.shouldConnect = false;
    this.stopPing();
    this.ws?.close();
    this.ws = null;
  }
}

export const wsClient = new WebSocketClient();
