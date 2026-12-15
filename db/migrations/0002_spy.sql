ALTER TABLE trades ADD COLUMN IF NOT EXISTS spy_entry_price double precision;
ALTER TABLE trades ADD COLUMN IF NOT EXISTS spy_exit_price double precision;
ALTER TABLE trades ADD COLUMN IF NOT EXISTS est_cost double precision;
