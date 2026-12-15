-- Anchorline Capital schema. Everything is logged: if it is not here, it did not happen.
CREATE TABLE IF NOT EXISTS sources (
  id text PRIMARY KEY, name text NOT NULL, kind text NOT NULL, is_primary boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS source_trust (
  source_id text NOT NULL, event_type text NOT NULL DEFAULT '*',
  alpha double precision NOT NULL, beta double precision NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (source_id, event_type)
);
CREATE TABLE IF NOT EXISTS source_trust_history (
  id bigserial PRIMARY KEY, source_id text NOT NULL, event_type text NOT NULL DEFAULT '*',
  trade_id text, outcome text NOT NULL, alpha double precision NOT NULL, beta double precision NOT NULL,
  trust double precision NOT NULL, note text, at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS news_items (
  id bigserial PRIMARY KEY, source_id text NOT NULL, external_id text NOT NULL, url text NOT NULL,
  headline text NOT NULL, summary text NOT NULL DEFAULT '', tickers text[] NOT NULL DEFAULT '{}',
  published_at timestamptz NOT NULL, fetched_at timestamptz NOT NULL DEFAULT now(),
  event_id bigint, status text NOT NULL DEFAULT 'new', status_reason text,
  UNIQUE (source_id, external_id)
);
CREATE TABLE IF NOT EXISTS events (
  id bigserial PRIMARY KEY, ticker text NOT NULL, event_type text NOT NULL, headline text NOT NULL,
  snippet text NOT NULL, primary_item_id bigint NOT NULL, source_id text NOT NULL, source_url text NOT NULL,
  published_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  judged boolean NOT NULL DEFAULT false, UNIQUE (ticker, primary_item_id)
);
CREATE TABLE IF NOT EXISTS judgments (
  id bigserial PRIMARY KEY, event_id bigint NOT NULL REFERENCES events(id), model text NOT NULL,
  direction text NOT NULL, materiality double precision, confidence double precision,
  expected_horizon_days int, reason text, key_fact text, valid boolean NOT NULL, invalid_reason text,
  raw jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS gemini_usage (
  id bigserial PRIMARY KEY, pt_day date NOT NULL, purpose text NOT NULL, model text NOT NULL,
  ok boolean NOT NULL, status int, input_tokens int NOT NULL DEFAULT 0, output_tokens int NOT NULL DEFAULT 0,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS rules_config (
  version serial PRIMARY KEY, rules jsonb NOT NULL, effective_at timestamptz NOT NULL DEFAULT now(),
  source_email_id text, interpretation text, created_by text NOT NULL DEFAULT 'system'
);
CREATE TABLE IF NOT EXISTS candidates (
  id bigserial PRIMARY KEY, event_id bigint NOT NULL, judgment_id bigint, ticker text NOT NULL,
  score double precision, decision text NOT NULL, reasons text[] NOT NULL DEFAULT '{}',
  rule_version int, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS trades (
  id text PRIMARY KEY, -- also the Alpaca client_order_id
  ticker text NOT NULL, event_id bigint, judgment_id bigint, source_id text, source_url text, event_type text,
  reason text NOT NULL, rule_version int NOT NULL, status text NOT NULL, -- planned|submitted|open|closing|closed|cancelled|rejected
  qty int NOT NULL, entry_order_id text, entry_price double precision, entry_at timestamptz, entry_date date,
  exit_deadline date, exit_order_id text, exit_price double precision, exit_at timestamptz, exit_reason text,
  stop_price double precision, target_price double precision, pnl double precision, return_pct double precision,
  spy_return_pct double precision, dry_run boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS equity_snapshots (
  id bigserial PRIMARY KEY, day date NOT NULL UNIQUE, equity double precision NOT NULL, cash double precision NOT NULL,
  spy_price double precision, at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS emails (
  id bigserial PRIMARY KEY, message_id text NOT NULL UNIQUE, from_addr text, subject text, received_at timestamptz,
  tier text NOT NULL, auth_result text, excerpt text, action text NOT NULL DEFAULT 'pending', action_detail text,
  rule_version int, reported boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS reports_sent (
  report_day date PRIMARY KEY, sent_at timestamptz NOT NULL DEFAULT now(), subject text, body_text text
);
CREATE TABLE IF NOT EXISTS run_log (
  id bigserial PRIMARY KEY, job text NOT NULL, status text NOT NULL, detail text, error text,
  started_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz
);
CREATE TABLE IF NOT EXISTS job_locks (name text PRIMARY KEY, locked_until timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS kv (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS daily_cost (
  day date PRIMARY KEY, gemini_calls int NOT NULL DEFAULT 0, input_tokens int NOT NULL DEFAULT 0,
  output_tokens int NOT NULL DEFAULT 0, actual_usd double precision NOT NULL DEFAULT 0,
  equivalent_usd double precision NOT NULL DEFAULT 0, hosting_usd double precision NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS families (
  id int PRIMARY KEY, name text NOT NULL, units double precision NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_news_status ON news_items(status, published_at);
CREATE INDEX IF NOT EXISTS idx_trades_status ON trades(status);
CREATE INDEX IF NOT EXISTS idx_usage_day ON gemini_usage(pt_day);
