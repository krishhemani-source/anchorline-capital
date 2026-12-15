import type { Db } from '../db/pool';
import type { Broker } from '../alpaca/broker';
import { reconcile, spyPrice } from './reconcile';
import { learnFromClosedTrades } from '../learning/trust';
import { computeDailyCost } from '../report/cost';
import { etDate } from '../time';
import { ptDay } from '../gemini/budget';

export const FAMILIES = 14;
export async function ensureFamilies(db: Db) {
  for (let i = 1; i <= FAMILIES; i++) await db.query('INSERT INTO families (id,name,units) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [i, `Family ${i}`, 10000 / FAMILIES]);
}

/** Record equity for the dashboard curve. Called by trade and eod jobs. */
export async function recordTick(db: Db, b: Broker) {
  const a = await b.account();
  await db.query('INSERT INTO equity_ticks (equity, cash, spy_price) VALUES ($1,$2,$3)', [Number(a.equity), Number(a.cash), await spyPrice(b)]);
  return a;
}

export async function runEod(db: Db, b: Broker, now: Date) {
  const rec = await reconcile(db, b, now);
  const a = await recordTick(db, b);
  const day = etDate(now);
  await db.query('INSERT INTO equity_snapshots (day, equity, cash, spy_price) VALUES ($1,$2,$3,$4) ON CONFLICT (day) DO UPDATE SET equity=$2, cash=$3, spy_price=$4, at=now()', [day, Number(a.equity), Number(a.cash), await spyPrice(b)]);
  const learned = await learnFromClosedTrades(db);
  await computeDailyCost(db, ptDay(now));
  await ensureFamilies(db);
  const exp = await db.query("UPDATE candidates c SET decision='rejected', reasons=ARRAY['expired: never became tradable within 24h'] WHERE decision='pending' AND created_at < now() - interval '24 hours' RETURNING id");
  return { rec, learned, expired: exp.length, equity: Number(a.equity) };
}
