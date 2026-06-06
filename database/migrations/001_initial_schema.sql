-- ============================================
-- SOLWEN Database Schema - Initial Migration
-- ============================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================
-- WALLETS
-- ============================================
CREATE TABLE wallets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(100) NOT NULL,
    public_key VARCHAR(100) NOT NULL UNIQUE,
    encrypted_private_key TEXT NOT NULL,
    encrypted_seed_phrase TEXT,
    derivation_path VARCHAR(100) DEFAULT 'm/44''/501''/0''/0''',
    is_active BOOLEAN DEFAULT true,
    is_hardware BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- TOKENS / ASSETS
-- ============================================
CREATE TABLE tokens (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    symbol VARCHAR(20) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    mint_address VARCHAR(100) NOT NULL UNIQUE,
    decimals INTEGER NOT NULL DEFAULT 9,
    coingecko_id VARCHAR(100),
    logo_uri TEXT,
    is_tracked BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO tokens (symbol, name, mint_address, decimals, coingecko_id) VALUES
    ('SOL', 'Solana', 'So11111111111111111111111111111111111111112', 9, 'solana'),
    ('USDC', 'USD Coin', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 6, 'usd-coin'),
    ('JUP', 'Jupiter', 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', 6, 'jupiter-exchange-solana'),
    ('JTO', 'Jito', 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL', 9, 'jito-governance'),
    ('RAY', 'Raydium', '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R', 6, 'raydium'),
    ('RENDER', 'Render', 'rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof', 8, 'render-token'),
    ('HNT', 'Helium', 'hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux', 8, 'helium'),
    ('GRASS', 'Grass', 'Grass7B4RdKfBCjTKgSqnXkqjwiGvQyFbuSCUJr3XXjs', 9, 'grass'),
    ('ONDO', 'Ondo', '2zzC22UBgJGCYPdFyo7GDwz9RRs6YgFDCGpQTHBHBjAU', 6, 'ondo-finance'),
    ('SYRUP', 'Maple Finance', 'SyRUPa2sZBMcGHPSjMBcVjJYq4DdEyBBPSvr9jjLFxV', 9, 'maple');

-- ============================================
-- PORTFOLIO SNAPSHOTS
-- ============================================
CREATE TABLE portfolio_snapshots (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
    total_value_usd DECIMAL(20, 6) NOT NULL,
    total_pnl_usd DECIMAL(20, 6) DEFAULT 0,
    total_pnl_percent DECIMAL(10, 4) DEFAULT 0,
    snapshot_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- POSITIONS (Spot Holdings)
-- ============================================
CREATE TABLE positions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
    token_id UUID NOT NULL REFERENCES tokens(id),
    symbol VARCHAR(20) NOT NULL,
    amount DECIMAL(30, 9) NOT NULL DEFAULT 0,
    avg_cost_usd DECIMAL(20, 6) DEFAULT 0,
    current_price_usd DECIMAL(20, 6) DEFAULT 0,
    current_value_usd DECIMAL(20, 6) DEFAULT 0,
    unrealized_pnl_usd DECIMAL(20, 6) DEFAULT 0,
    unrealized_pnl_percent DECIMAL(10, 4) DEFAULT 0,
    allocation_percent DECIMAL(10, 4) DEFAULT 0,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- PERP POSITIONS (Drift)
-- ============================================
CREATE TABLE perp_positions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
    drift_market_index INTEGER NOT NULL,
    symbol VARCHAR(20) NOT NULL,
    side VARCHAR(10) NOT NULL CHECK (side IN ('long', 'short')),
    size DECIMAL(20, 6) NOT NULL,
    notional_usd DECIMAL(20, 6) NOT NULL,
    entry_price DECIMAL(20, 6) NOT NULL,
    mark_price DECIMAL(20, 6) DEFAULT 0,
    liquidation_price DECIMAL(20, 6),
    leverage DECIMAL(10, 4) DEFAULT 1,
    margin_usd DECIMAL(20, 6) NOT NULL,
    unrealized_pnl_usd DECIMAL(20, 6) DEFAULT 0,
    funding_pnl_usd DECIMAL(20, 6) DEFAULT 0,
    stop_loss_price DECIMAL(20, 6),
    take_profit_price DECIMAL(20, 6),
    status VARCHAR(20) DEFAULT 'open' CHECK (status IN ('open', 'closed', 'liquidated')),
    opened_at TIMESTAMPTZ DEFAULT NOW(),
    closed_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- TRADES (Execution History)
-- ============================================
CREATE TABLE trades (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
    trade_type VARCHAR(20) NOT NULL CHECK (trade_type IN ('spot_buy', 'spot_sell', 'perp_open', 'perp_close', 'rebalance')),
    symbol VARCHAR(20) NOT NULL,
    side VARCHAR(10) NOT NULL CHECK (side IN ('buy', 'sell', 'long', 'short')),
    amount DECIMAL(30, 9) NOT NULL,
    price_usd DECIMAL(20, 6) NOT NULL,
    value_usd DECIMAL(20, 6) NOT NULL,
    fee_usd DECIMAL(20, 6) DEFAULT 0,
    slippage_percent DECIMAL(10, 6) DEFAULT 0,
    tx_signature VARCHAR(200),
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'failed')),
    agent_triggered BOOLEAN DEFAULT false,
    agent_reason TEXT,
    executed_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- ORDERS (Open Orders)
-- ============================================
CREATE TABLE orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
    order_type VARCHAR(20) NOT NULL CHECK (order_type IN ('market', 'limit', 'stop_loss', 'take_profit')),
    trade_type VARCHAR(20) NOT NULL CHECK (trade_type IN ('spot', 'perp')),
    symbol VARCHAR(20) NOT NULL,
    side VARCHAR(10) NOT NULL,
    amount DECIMAL(30, 9) NOT NULL,
    target_price DECIMAL(20, 6),
    trigger_price DECIMAL(20, 6),
    status VARCHAR(20) DEFAULT 'open' CHECK (status IN ('open', 'filled', 'cancelled', 'expired')),
    drift_order_id INTEGER,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    filled_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ
);

-- ============================================
-- AGENT LOGS
-- ============================================
CREATE TABLE agent_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    log_type VARCHAR(30) NOT NULL CHECK (log_type IN ('command', 'analysis', 'decision', 'execution', 'error', 'risk_alert', 'market_update')),
    message TEXT NOT NULL,
    data JSONB,
    wallet_id UUID REFERENCES wallets(id),
    trade_id UUID REFERENCES trades(id),
    severity VARCHAR(10) DEFAULT 'info' CHECK (severity IN ('debug', 'info', 'warn', 'error', 'critical')),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- RISK EVENTS
-- ============================================
CREATE TABLE risk_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
    event_type VARCHAR(50) NOT NULL,
    severity VARCHAR(10) NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    description TEXT NOT NULL,
    current_value DECIMAL(20, 6),
    threshold_value DECIMAL(20, 6),
    action_taken TEXT,
    resolved BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    resolved_at TIMESTAMPTZ
);

-- ============================================
-- MARKET DATA CACHE
-- ============================================
CREATE TABLE market_prices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    symbol VARCHAR(20) NOT NULL,
    price_usd DECIMAL(20, 6) NOT NULL,
    price_change_24h DECIMAL(10, 4),
    price_change_7d DECIMAL(10, 4),
    volume_24h_usd DECIMAL(30, 2),
    market_cap_usd DECIMAL(30, 2),
    source VARCHAR(50) DEFAULT 'jupiter',
    fetched_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX idx_market_prices_symbol ON market_prices(symbol);

-- ============================================
-- AUTO-COMPOUND LOG
-- ============================================
CREATE TABLE compound_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
    profit_usd DECIMAL(20, 6) NOT NULL,
    reinvested_usd DECIMAL(20, 6) NOT NULL,
    strategy TEXT NOT NULL,
    trades_executed JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- RISK SETTINGS
-- ============================================
CREATE TABLE risk_settings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE UNIQUE,
    max_daily_loss_percent DECIMAL(10, 4) DEFAULT 5.0,
    max_drawdown_percent DECIMAL(10, 4) DEFAULT 15.0,
    max_position_size_percent DECIMAL(10, 4) DEFAULT 20.0,
    max_leverage DECIMAL(10, 4) DEFAULT 5.0,
    max_concentration_percent DECIMAL(10, 4) DEFAULT 30.0,
    kill_switch_enabled BOOLEAN DEFAULT false,
    auto_stop_loss BOOLEAN DEFAULT true,
    stop_loss_percent DECIMAL(10, 4) DEFAULT 5.0,
    take_profit_percent DECIMAL(10, 4) DEFAULT 10.0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- INDEXES
-- ============================================
CREATE INDEX idx_portfolio_snapshots_wallet ON portfolio_snapshots(wallet_id, snapshot_at DESC);
CREATE INDEX idx_positions_wallet ON positions(wallet_id);
CREATE INDEX idx_perp_positions_wallet ON perp_positions(wallet_id, status);
CREATE INDEX idx_trades_wallet ON trades(wallet_id, executed_at DESC);
CREATE INDEX idx_agent_logs_created ON agent_logs(created_at DESC);
CREATE INDEX idx_agent_logs_type ON agent_logs(log_type, created_at DESC);
CREATE INDEX idx_risk_events_wallet ON risk_events(wallet_id, created_at DESC);
CREATE INDEX idx_market_prices_fetched ON market_prices(fetched_at DESC);

-- ============================================
-- TRIGGERS
-- ============================================
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER wallets_updated_at BEFORE UPDATE ON wallets
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER positions_updated_at BEFORE UPDATE ON positions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER perp_positions_updated_at BEFORE UPDATE ON perp_positions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER risk_settings_updated_at BEFORE UPDATE ON risk_settings
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Add unique constraint for positions upsert
CREATE UNIQUE INDEX IF NOT EXISTS idx_positions_wallet_token ON positions(wallet_id, token_id);
