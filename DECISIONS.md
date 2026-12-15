# DECISIONS

| # | Decision | Why |
|---|----------|-----|
| D1 | Deadline 16 Dec 2026; test window moved (confirmed by Krish). Build for go-live before the 16 Dec US open. | Brief + Krish's message |
| D2 | Entry day counts as trading day 1; `max_hold_trading_days=3` means flat by the end of the 3rd trading day. | Safe reading of "sold within 3 trading days" |
| D3 | Uniform bracket: 4% stop, 6% target for ALL event types (event-neutral). | Krish: keep it neutral across all news |
| D4 | Position cap 10% of current equity (pilot ceiling, also the safety-floor maximum); cash buffer 10%. Sizing from cash only, whole shares. | Pilot rules 4 and 5 |
| D5 | Rule bounds (`lib/rules/config.ts`): no email can raise the cap above 10%, hold above 3 days, or touch margin/shorting. Tightening always accepted. | Safety floor |
| D6 | Equal 1/14 family units. | Brief default |
| D7 | Local dev DB: PGlite; production: Neon. Patterns reused from the earlier basil-brass project. | Stack already known |
