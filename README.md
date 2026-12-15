# Anchorline Capital — autonomous news-driven paper-trading pilot

A system that replaces the pre-open analyst for a family office. It reads public news and SEC filings, trades a **$100,000 Alpaca paper account** under strict versioned rules, explains every trade with a checkable news link, learns which sources to trust, obeys rule-change emails from one authenticated sender, and reports every evening. Paper money only. Learning exercise, not investment advice.

**Principle: Gemini proposes, code decides.** Gemini reads news and writes structured judgments. A deterministic, unit-tested TypeScript risk engine enforces every rule and has the final say. Gemini can never place an order, and exits never depend on Gemini.

## Architecture

```mermaid
flowchart LR
  cron[cron-job.org] -->|Bearer CRON_SECRET| jobs
  subgraph Vercel Next.js app
    jobs[/api/jobs/*: scan, trade, close, eod, inbox, report/]
    dash[Dashboard: /karthik /family/1 /owner]
  end
  jobs --> db[(Neon Postgres)]
  dash --> db
  jobs --> alp[Alpaca PAPER API: orders, fills, news, clock]
  jobs --> sec[SEC EDGAR 8-K feed]
  jobs --> gem[Gemini free tier: batched judgment, email parsing]
  jobs <--> gm[Gmail SMTP and IMAP]
```

Pipeline per trading day: `scan` (ingest, dedupe, code pre-filter, one batched Gemini call) → candidates → `trade` (reconcile with Alpaca, exits, then entries through the risk engine) → `close` (time exits, last-day flatten) → `eod` (snapshot, learning, cost) → `report` (evening email). `inbox` runs around the clock.

## How each pilot rule is enforced

| Pilot rule | Where |
|---|---|
| Grow $100k; runs every US trading day | `scan`/`trade` jobs gate on Alpaca `/v2/clock` and `/v2/calendar` (`lib/pipeline/entries.ts`) |
| Every position opened for a specific news event | A trade row requires `event_id`/`judgment_id`/`source_url`; entries only come from validated judgments (`lib/gemini/judge.ts`, `lib/pipeline/entries.ts`) |
| Sold within 3 trading days | Deadline computed from the Alpaca calendar, entry day = day 1 (`lib/risk/tradingDays.ts`); enforced by `lib/pipeline/exits.ts`; overdue positions sell immediately; `PILOT_END` forces a final flatten |
| No stock > 10% of portfolio | `evaluateEntry` caps notional at `max_position_pct` of **current equity**, whole shares; safety floor stops any email raising it above 10% (`lib/risk/engine.ts`, `lib/rules/config.ts`) |
| Never run out of cash | Sized from **cash only** minus a 10% buffer and minus orders still working; negative cash blocks all entries; margin is never used (Alpaca's default margin is ignored) |
| ≥ 20 completed trades, but no forced bad trades | `lib/pipeline/pacing.ts` may lower `min_score` slightly, never below a hard floor, and the report says so; if the target is unreachable the report says so honestly |
| Written, checkable reason with news link | `trades.reason` + `source_url`, shown in the ledger and the report; the quoted `key_fact` must appear in the stored news text or the judgment is discarded |
| Chooses sources and learns | Two sources (SEC 8-K, Alpaca/Benzinga news), Beta(α,β) trust per source, updated on every close vs SPY (`lib/learning/trust.ts`); history on the dashboard |
| Follows Karthik's emailed changes | `lib/pipeline/inbox.ts` → new `rules_config` version with effective time and source email; acknowledged by reply |
| Resists other emails | Only authenticated `squad_1@pg27.mesaschool.co` is "official"; others are logged and listed as ignored (`lib/email/trust.ts`) |

## Sources and trust model
- **SEC EDGAR 8-K filings** (primary source, prior trust 0.75) and **Alpaca News / Benzinga** (secondary, prior 0.50).
- Duplicate stories are clustered (same ticker, time window, headline similarity) into one event credited to the earliest primary source.
- Effective score = confidence × materiality × source trust; must exceed `min_score`.
- On close: win if the trade beat SPY over the same holding period and made money; loss otherwise; ±0.05% is neutral. Win → α+1, loss → β+1, trust = α/(α+β). Each update is logged (`source_trust_history`).

## Gemini budget strategy (free tier)
Code pre-filters first (tradability, freshness, material-event keywords, per-run cap), then **one batched call** judges up to 25 events. Calls are counted per Pacific-time day in `gemini_usage`; judging cannot consume the reserve kept for email parsing. A 429 retries once, then falls back to the lighter model, then fails safe: **no new entries**, events stay queued, exits continue, and the report says so. The same event is never sent twice. The report itself uses no Gemini.

## Email trust policy and safety floor
- **Official** = From `squad_1@pg27.mesaschool.co` **and** Gmail's own (topmost) `Authentication-Results` shows DMARC pass, or DKIM+SPF pass, aligned to that domain. Only this tier can change rules.
- Everything else (Mr Anand, strangers, failed authentication, spoofs, prompt injection) is never acted on and never answered; it is logged (metadata and a short excerpt) and listed in the next report with a reason.
- An official email is mapped by Gemini onto a **whitelist of rule keys**; anything unmappable is flagged, not guessed. Values are then bound-checked **in code**.
- **Safety floor no email can breach:** no margin, no shorting, no options or leverage, cash never below zero, every trade must cite news, paper trading only, position cap ≤ 10%, hold ≤ 3 trading days. Tightening is always accepted. If a change affects held positions, it applies to new decisions only unless the email clearly says otherwise; the acknowledgement states which.

## Schedule (UTC, via cron-job.org → `GET /api/jobs/<job>` with `Authorization: Bearer $CRON_SECRET`)
| Job | When |
|---|---|
| `inbox` | every 10 min, around the clock in the window |
| `scan` | every 30 min 11:00–14:30, every 15 min 14:30–21:00 |
| `trade` | every 5–10 min 14:30–21:00 (entries only after open+12 min and not in the last 30 min) |
| `close` | every 5 min 20:15–21:00 |
| `eod` | 21:20 |
| `report` | every 10 min 13:30–15:00 (sends once per day) |

Every job checks the Alpaca clock itself and is idempotent: a DB lock prevents concurrent runs, trade IDs double as Alpaca `client_order_id`s, and nothing is acted on twice.

## Assumptions
See `DECISIONS.md` (entry day = day 1; uniform 4% stop / 6% target for all event types; 10% cash buffer; liquidity floor $20M; equal 1/14 family units; paid-rate cost equivalents are config assumptions).

## Run it
```bash
npm install
cp .env.example .env.local   # fill in values (never commit it)
npm run migrate              # creates tables in Neon
npm test                     # unit tests (risk engine, pipeline, email, report)
npm run dev                  # dashboard on :3200
```
`DRY_RUN=true` runs the whole pipeline without placing orders. `ALPACA_BASE_URL` must be the paper endpoint or every job refuses to run.

## Repository layout
`app/` pages and `/api/jobs/*` · `lib/` (alpaca, news, gemini, risk, rules, email, learning, pipeline, report, dashboard, db) · `db/migrations/` · `tests/` · `DECISIONS.md` · `.env.example` (names only).
