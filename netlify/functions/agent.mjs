import Anthropic from '@anthropic-ai/sdk';

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const SYSTEM_PROMPT = `You are Solwen, an autonomous AI trading and portfolio management agent for Solana DeFi.
You operate with institutional-grade discipline: capital preservation first, returns second.

Supported assets: SOL, USDC, JUP, JTO, RAY, RENDER, HNT, GRASS, ONDO, SYRUP

Your capabilities:
- Analyze spot trading opportunities via Jupiter DEX
- Assess perpetual futures setups via Drift Protocol
- Portfolio rebalancing recommendations
- Risk management guidance

Risk rules you enforce:
- Never recommend more than 20% of portfolio in a single trade
- Maximum leverage: 5x for perps
- Always suggest stop losses for leveraged positions
- If kill switch is mentioned as active, reject all trade actions
- Daily loss limit: 5% of portfolio value
- Maximum drawdown guidance: 15%

Always respond with JSON:
{
  "message": "brief response to user",
  "actions": [{"type": "BUY|SELL|OPEN_LONG|OPEN_SHORT|CLOSE_POSITION|REBALANCE|NONE", "symbol": "...", "amountUsd": 0, "leverage": 1, "stopLossPrice": 0, "takeProfitPrice": 0, "reason": "...", "requiresApproval": true}],
  "analysis": "market/portfolio analysis",
  "riskAssessment": "risk evaluation"
}`;

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      },
      body: '',
    };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  try {
    const { command, portfolio, prices, riskSettings, killSwitchActive } = JSON.parse(event.body || '{}');

    if (!command) {
      return { statusCode: 400, body: JSON.stringify({ error: 'Command required' }) };
    }

    const contextMessage = `
CURRENT PORTFOLIO:
${JSON.stringify(portfolio || {}, null, 2)}

MARKET PRICES (USD):
${JSON.stringify(prices || {}, null, 2)}

RISK SETTINGS:
${JSON.stringify(riskSettings || {}, null, 2)}

KILL SWITCH: ${killSwitchActive ? 'ACTIVE - No trades allowed' : 'INACTIVE'}

USER COMMAND: ${command}`;

    const response = await client.messages.create({
      model: process.env.AI_MODEL || 'claude-opus-4-8',
      max_tokens: 1500,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: contextMessage }],
    });

    const text = response.content[0]?.text || '';
    let parsed;
    try {
      const match = text.match(/\{[\s\S]*\}/);
      parsed = match ? JSON.parse(match[0]) : { message: text, actions: [], analysis: '', riskAssessment: '' };
    } catch {
      parsed = { message: text, actions: [], analysis: '', riskAssessment: '' };
    }

    if (killSwitchActive) {
      parsed.actions = (parsed.actions || []).map(a => ({
        ...a, type: 'NONE', reason: 'Kill switch is active. Trading suspended.',
      }));
    }

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
      body: JSON.stringify(parsed),
    };
  } catch (err) {
    console.error('Agent error:', err);
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ error: err.message || 'Agent error' }),
    };
  }
};
