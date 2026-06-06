const JUPITER_API = 'https://quote-api.jup.ag/v6';

const TOKEN_MINTS = {
  SOL: 'So11111111111111111111111111111111111111112',
  USDC: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  JUP: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  JTO: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL',
  RAY: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
  RENDER: 'rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof',
  HNT: 'hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux',
  GRASS: 'Grass7B4RdKfBCjTKgSqnXkqjwiGvQyFbuSCUJr3XXjs',
  ONDO: '2zzC22UBgJGCYPdFyo7GDwz9RRs6YgFDCGpQTHBHBjAU',
  SYRUP: 'SyRUPa2sZBMcGHPSjMBcVjJYq4DdEyBBPSvr9jjLFxV',
};

const TOKEN_DECIMALS = {
  SOL: 9, USDC: 6, JUP: 6, JTO: 9, RAY: 6,
  RENDER: 8, HNT: 8, GRASS: 9, ONDO: 6, SYRUP: 9,
};

async function getPrice(symbol) {
  if (symbol === 'USDC') return 1.0;
  const mint = TOKEN_MINTS[symbol];
  const usdcMint = TOKEN_MINTS['USDC'];
  const decimals = TOKEN_DECIMALS[symbol] || 9;
  const oneUnit = Math.pow(10, decimals);

  const url = `${JUPITER_API}/quote?inputMint=${mint}&outputMint=${usdcMint}&amount=${oneUnit}&slippageBps=50`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!resp.ok) throw new Error(`Jupiter error: ${resp.status}`);
  const data = await resp.json();
  return parseFloat(data.outAmount) / 1e6;
}

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS' },
      body: '',
    };
  }

  try {
    const symbols = Object.keys(TOKEN_MINTS).filter(s => s !== 'USDC');
    const results = await Promise.allSettled(symbols.map(async s => ({ symbol: s, price: await getPrice(s) })));

    const prices = { USDC: 1.0 };
    for (const r of results) {
      if (r.status === 'fulfilled') prices[r.value.symbol] = r.value.price;
    }

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=12',
      },
      body: JSON.stringify(prices),
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ error: err.message }),
    };
  }
};
