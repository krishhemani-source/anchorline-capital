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

## Later decisions (build day)
- **D8 Scheduling:** one cron-job.org entry calls `/api/jobs/tick` every 5 minutes; the tick runs whichever of inbox/scan/trade/close/eod/report are due (UTC). Each job still checks the Alpaca clock and holds its own DB lock, so late or repeated ticks are harmless.
- **D9 No fixed pilot window:** grading time is unknown (any time in ~20-25 days), so `PILOT_START`/`PILOT_END` are left empty. The system runs continuously; the 3-trading-day exit rule still applies to every position.
- **D10 Scan window:** the scan job only runs weekdays 13:00-20:59 UTC so overnight news never uses the Gemini calls reserved for market hours.
- **D11 Email trust:** strict by default. Only the official sender with Gmail-verified authentication can change rules; real mail passed (dmarc/dkim/spf) in testing. The reader also checks Spam (last 2 days) because Gmail filed a test email there.
- **D12 Liquidity floor** $20M average daily dollar volume; **priced-in filter** skips entries already up more than 3% since the news; entries start 12 min after the open and stop 30 min before the close.
- **D13 DRY_RUN** defaults to true and is switched off deliberately; Alpaca base URL must be the paper endpoint or every job refuses to run.
- **D14 SEC contact** is a generic line with no personal email in it.
