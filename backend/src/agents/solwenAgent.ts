import Anthropic from '@anthropic-ai/sdk';
import { db } from '../db/client';
import { RiskEngine } from '../risk/riskEngine';
import { WebSocketManager } from '../services/websocket';
import { getAllTokenPrices } from '../blockchain/jupiter';

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

export interface AgentCommand {
  walletId: string;
  command: string;
  context?: Record<string, unknown>;
}

export interface AgentResponse {
  message: string;
  actions: AgentAction[];
  analysis?: string;
  riskAssessment?: string;
}

export interface AgentAction {
  type: 'BUY' | 'SELL' | 'OPEN_LONG' | 'OPEN_SHORT' | 'CLOSE_POSITION' | 'REBALANCE' | 'SET_STOP_LOSS' | 'SET_TAKE_PROFIT' | 'NONE';
  symbol?: string;
  amountUsd?: number;
  leverage?: number;
  stopLossPrice?: number;
  takeProfitPrice?: number;
  reason: string;
  requiresApproval: boolean;
}

const SYSTEM_PROMPT = `You are Solwen, an autonomous AI trading and portfolio management agent for Solana DeFi.
You operate with institutional-grade discipline: capital preservation first, returns second.

Your supported assets: SOL, USDC, JUP, JTO, RAY, RENDER, HNT, GRASS, ONDO, SYRUP

Your capabilities:
- Spot trading via Jupiter (swaps between any supported tokens)
- Perpetual futures via Drift Protocol (long/short with leverage up to 5x)
- Portfolio rebalancing
- Risk management (stop losses, take profits, position sizing)
- Market analysis and recommendations

When analyzing commands, you must:
1. Interpret the user's intent precisely
2. Check current portfolio allocation and risk levels
3. Assess market conditions
4. Ensure the action complies with risk parameters
5. Provide clear reasoning for all recommendations

Risk rules you must enforce:
- Never recommend more than 20% of portfolio in a single trade
- Maximum leverage: 5x
- Always suggest stop losses for perp positions
- If kill switch is active, reject all trade actions
- Daily loss limit: 5% of portfolio value
- Maximum drawdown: 15%

Response format: Always return structured JSON with 'message', 'actions', 'analysis', and 'riskAssessment' fields.`;

export class SolwenAgent {
  private riskEngine: RiskEngine;
  private wsManager: WebSocketManager;
  private conversationHistory: Map<string, Anthropic.Messages.MessageParam[]> = new Map();

  constructor(riskEngine: RiskEngine, wsManager: WebSocketManager) {
    this.riskEngine = riskEngine;
    this.wsManager = wsManager;
  }

  async processCommand(cmd: AgentCommand): Promise<AgentResponse> {
    await this.logAgentActivity(cmd.walletId, 'command', `User command: ${cmd.command}`);

    const killSwitchActive = await this.riskEngine.isKillSwitchActive(cmd.walletId);

    const portfolioContext = await this.getPortfolioContext(cmd.walletId);
    const marketContext = await this.getMarketContext();
    const riskContext = await this.getRiskContext(cmd.walletId);

    const contextMessage = `
CURRENT PORTFOLIO:
${JSON.stringify(portfolioContext, null, 2)}

MARKET PRICES (USD):
${JSON.stringify(marketContext, null, 2)}

RISK STATUS:
${JSON.stringify(riskContext, null, 2)}

KILL SWITCH: ${killSwitchActive ? 'ACTIVE - No trades allowed' : 'INACTIVE'}

USER COMMAND: ${cmd.command}

Respond with a JSON object: {
  "message": "brief response to user",
  "actions": [{"type": "BUY|SELL|OPEN_LONG|OPEN_SHORT|CLOSE_POSITION|REBALANCE|SET_STOP_LOSS|SET_TAKE_PROFIT|NONE", "symbol": "...", "amountUsd": 0, "leverage": 1, "stopLossPrice": 0, "takeProfitPrice": 0, "reason": "...", "requiresApproval": true|false}],
  "analysis": "market/portfolio analysis",
  "riskAssessment": "risk evaluation"
}`;

    const history = this.conversationHistory.get(cmd.walletId) || [];
    history.push({ role: 'user', content: contextMessage });

    if (history.length > 20) {
      history.splice(0, history.length - 20);
    }

    const response = await client.messages.create({
      model: process.env.AI_MODEL || 'claude-opus-4-8',
      max_tokens: 2000,
      system: SYSTEM_PROMPT,
      messages: history,
    });

    const assistantContent = response.content[0];
    if (assistantContent.type !== 'text') {
      throw new Error('Unexpected response type from AI');
    }

    history.push({ role: 'assistant', content: assistantContent.text });
    this.conversationHistory.set(cmd.walletId, history);

    let agentResponse: AgentResponse;
    try {
      const jsonMatch = assistantContent.text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('No JSON found in response');
      agentResponse = JSON.parse(jsonMatch[0]);
    } catch {
      agentResponse = {
        message: assistantContent.text,
        actions: [{ type: 'NONE', reason: 'Could not parse structured response', requiresApproval: false }],
      };
    }

    if (killSwitchActive) {
      agentResponse.actions = agentResponse.actions.map(a => ({
        ...a,
        type: 'NONE' as const,
        reason: 'Kill switch is active. Trading suspended.',
      }));
    }

    await this.logAgentActivity(
      cmd.walletId,
      'decision',
      agentResponse.message,
      { actions: agentResponse.actions, analysis: agentResponse.analysis }
    );

    this.wsManager.broadcastToWallet(cmd.walletId, 'agent_response', agentResponse);

    return agentResponse;
  }

  async generateMarketAnalysis(walletId: string): Promise<string> {
    const portfolioContext = await this.getPortfolioContext(walletId);
    const marketContext = await this.getMarketContext();

    const response = await client.messages.create({
      model: process.env.AI_MODEL || 'claude-opus-4-8',
      max_tokens: 1500,
      system: SYSTEM_PROMPT,
      messages: [{
        role: 'user',
        content: `Analyze current market conditions and portfolio for opportunities and risks.

Portfolio: ${JSON.stringify(portfolioContext, null, 2)}
Market Prices: ${JSON.stringify(marketContext, null, 2)}

Provide a concise market analysis with specific actionable insights.`,
      }],
    });

    const content = response.content[0];
    if (content.type !== 'text') return 'Analysis unavailable';

    await this.logAgentActivity(walletId, 'analysis', content.text);
    return content.text;
  }

  async generateRebalancePlan(
    walletId: string,
    targetAllocations: Record<string, number>
  ): Promise<AgentAction[]> {
    const portfolioContext = await this.getPortfolioContext(walletId);
    const marketContext = await this.getMarketContext();

    const response = await client.messages.create({
      model: process.env.AI_MODEL || 'claude-opus-4-8',
      max_tokens: 2000,
      system: SYSTEM_PROMPT,
      messages: [{
        role: 'user',
        content: `Generate a rebalancing plan to achieve these target allocations:
${JSON.stringify(targetAllocations)}

Current portfolio: ${JSON.stringify(portfolioContext, null, 2)}
Current prices: ${JSON.stringify(marketContext, null, 2)}

Return JSON array of trade actions needed to rebalance.`,
      }],
    });

    const content = response.content[0];
    if (content.type !== 'text') return [];

    try {
      const jsonMatch = content.text.match(/\[[\s\S]*\]/);
      if (!jsonMatch) return [];
      return JSON.parse(jsonMatch[0]);
    } catch {
      return [];
    }
  }

  private async getPortfolioContext(walletId: string): Promise<unknown> {
    const { rows: positions } = await db.query(
      'SELECT symbol, amount, current_price_usd, current_value_usd, allocation_percent FROM positions WHERE wallet_id = $1',
      [walletId]
    );
    const { rows: snapshots } = await db.query(
      'SELECT total_value_usd FROM portfolio_snapshots WHERE wallet_id = $1 ORDER BY snapshot_at DESC LIMIT 1',
      [walletId]
    );
    return {
      totalValueUsd: snapshots[0]?.total_value_usd ?? 0,
      positions,
    };
  }

  private async getMarketContext(): Promise<Record<string, number>> {
    return getAllTokenPrices();
  }

  private async getRiskContext(walletId: string): Promise<unknown> {
    const settings = await this.riskEngine.getRiskSettings(walletId);
    return settings;
  }

  private async logAgentActivity(
    walletId: string,
    logType: string,
    message: string,
    data?: unknown
  ): Promise<void> {
    await db.query(
      `INSERT INTO agent_logs (wallet_id, log_type, message, data) VALUES ($1, $2, $3, $4)`,
      [walletId, logType, message.slice(0, 2000), data ? JSON.stringify(data) : null]
    );
  }
}
