ALTER TABLE judgments ADD COLUMN IF NOT EXISTS sector text;
ALTER TABLE judgments ADD COLUMN IF NOT EXISTS industry text;
ALTER TABLE trades ADD COLUMN IF NOT EXISTS sector text;
ALTER TABLE emails ADD COLUMN IF NOT EXISTS body text;
CREATE TABLE IF NOT EXISTS equity_ticks (
  id bigserial PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), equity double precision NOT NULL, cash double precision NOT NULL, spy_price double precision
);
CREATE INDEX IF NOT EXISTS idx_ticks_at ON equity_ticks(at);
