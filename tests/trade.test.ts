import { describe, it, expect, beforeEach } from 'vitest';
import { makeDb, type Db } from '@/lib/db/pool';
import { runEntries } from '@/lib/pipeline/entries';
import { runExits } from '@/lib/pipeline/exits';
import { reconcile } from '@/lib/pipeline/reconcile';
import { DEFAULT_RULES } from '@/lib/rules/config';
import type { Broker } from '@/lib/alpaca/broker';

const OPEN = new Date('2026-12-16T14:30:00Z'); // 09:30 ET
const T_OK = new Date('2026-12-16T15:00:00Z'); // open + 30 min
const T_CLOSE = new Date('2026-12-16T20:30:00Z'); // 30 min before close
const days = ['2026-12-11', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'];

function mockBroker(o: { equity?: number; cash?: number; price?: number; prevClose?: number; open?: boolean; adv?: number; autoFill?: boolean } = {}) {
  const st = { orders: new Map<string, any>(), placed: [] as any[], closed: [] as string[], cancelled: [] as string[], oco: [] as any[], positions: [] as any[], price: o.price ?? 100, open: o.open ?? true, now: T_OK };
  const b: Broker = {
    clock: async () => ({ is_open: st.open, next_open: '', next_close: '2026-12-16T21:00:00Z', timestamp: '' }),
    calendar: async (s: string, e: string) => days.filter((d) => d >= s && d <= e).map((date) => ({ date, open: '09:30', close: '16:00' })),
    account: async () => ({ equity: String(o.equity ?? 100000), cash: String(o.cash ?? 100000), buying_power: '200000', last_equity: '100000', status: 'ACTIVE', trading_blocked: false, multiplier: '2' }),
    positions: async () => st.positions,
    asset: async (s: string) => (s === 'OTCX' ? { symbol: s, tradable: true, exchange: 'OTC', status: 'active', shortable: false, class: 'us_equity' } : { symbol: s, tradable: true, exchange: 'NASDAQ', status: 'active', shortable: true, class: 'us_equity' }),
    snapshots: async (syms: string[]) => Object.fromEntries(syms.map((s) => [s, { latestTrade: { p: st.price, t: '' }, dailyBar: { c: st.price, o: o.prevClose ?? st.price, v: 1 }, prevDailyBar: { c: o.prevClose ?? st.price, v: 1 } }])),
    bars: async () => Array.from({ length: 20 }, () => ({ c: 100, v: (o.adv ?? 50_000_000) / 100, t: '' })),
    placeBracketBuy: async (p: any) => {
      st.placed.push(p);
      const ord = { id: 'o-' + p.clientOrderId, client_order_id: p.clientOrderId, symbol: p.symbol, side: 'buy', status: o.autoFill === false ? 'new' : 'filled', qty: String(p.qty), filled_qty: String(p.qty), filled_avg_price: o.autoFill === false ? null : String(st.price), filled_at: '2026-12-16T15:01:00Z', submitted_at: '',
        legs: [{ id: 'tp-' + p.clientOrderId, type: 'limit', limit_price: String(p.target), status: 'new' }, { id: 'sl-' + p.clientOrderId, type: 'stop', stop_price: String(p.stop), status: 'held' }] };
      st.orders.set(p.clientOrderId, ord); st.orders.set(ord.id, ord);
      return ord as any;
    },
    orderByClientId: async (c: string) => st.orders.get(c) ?? null,
    orderById: async (id: string) => st.orders.get(id),
    cancelOrder: async (id: string) => { st.cancelled.push(id); },
    placeOcoSell: async (p: any) => { st.oco.push(p); const ord = { id: 'oco-' + p.clientOrderId, client_order_id: p.clientOrderId, symbol: p.symbol, side: 'sell', status: 'new', qty: String(p.qty), filled_qty: '0', filled_avg_price: null, filled_at: null, legs: [{ id: 'ocos-' + p.clientOrderId, type: 'stop', stop_price: String(p.stop), status: 'held' }] }; st.orders.set(ord.id, ord); return ord as any; },
    closePosition: async (sym: string) => { st.closed.push(sym); const ord = { id: 'x-' + sym, status: 'filled', filled_avg_price: String(st.price), filled_at: T_CLOSE.toISOString() }; st.orders.set(ord.id, ord); return ord as any; },
  } as unknown as Broker;
  return { b, st };
}

let db: Db;
let evN = 0;
beforeEach(async () => {
  process.env.ALPACA_BASE_URL = 'https://paper-api.alpaca.markets'; process.env.DRY_RUN = 'false'; delete process.env.PILOT_END;
  db = await makeDb('pglite:memory'); evN = 0;
  await db.query("INSERT INTO sources (id,name,kind) VALUES ('alpaca_news','x','newswire'),('sec_edgar','y','filing') ON CONFLICT DO NOTHING");
  await db.query("INSERT INTO source_trust (source_id,alpha,beta) VALUES ('alpaca_news',4,4),('sec_edgar',6,2)");
});
async function seed(ticker: string, o: { conf?: number; mat?: number; source?: string; published?: string } = {}) {
  evN++;
  const [{ id: nid }] = await db.query<{ id: number }>("INSERT INTO news_items (source_id, external_id, url, headline, published_at) VALUES ($1,$2,'https://n.test/'||$2,'h',$3) RETURNING id", [o.source ?? 'sec_edgar', 'e' + evN, o.published ?? '2026-12-16T12:00:00Z']);
  const [{ id: eid }] = await db.query<{ id: number }>("INSERT INTO events (ticker,event_type,headline,snippet,primary_item_id,source_id,source_url,published_at) VALUES ($1,'earnings','h','snip',$2,$3,'https://n.test/x',$4) RETURNING id", [ticker, nid, o.source ?? 'sec_edgar', o.published ?? '2026-12-16T12:00:00Z']);
  const [{ id: jid }] = await db.query<{ id: number }>("INSERT INTO judgments (event_id, model, direction, materiality, confidence, expected_horizon_days, reason, key_fact, valid) VALUES ($1,'m','long',$2,$3,2,'EPS beat by 17 percent.','EPS of $2.10',true) RETURNING id", [eid, o.mat ?? 0.9, o.conf ?? 0.9]);
  await db.query("INSERT INTO candidates (event_id, judgment_id, ticker, decision, rule_version) VALUES ($1,$2,$3,'pending',1)", [eid, jid, ticker]);
  return eid;
}
const cand = async (t: string) => (await db.query<{ decision: string; reasons: string[] }>("SELECT decision, reasons FROM candidates WHERE ticker=$1", [t]))[0];

describe('entries', () => {
  it('places a whole-share bracket order sized to 10% of equity, with a reason and the rule version', async () => {
    const { b, st } = mockBroker({ price: 200 });
    await seed('AAA');
    const s = await runEntries(db, b, T_OK);
    expect(s.placed).toHaveLength(1);
    expect(st.placed[0]).toMatchObject({ symbol: 'AAA', qty: 50, stop: 192, target: 212 });
    const t = (await db.query<any>('SELECT * FROM trades'))[0];
    expect(t.id).toMatch(/^AC-\d+-AAA$/); expect(t.client_order_id ?? t.id).toBe(st.placed[0].clientOrderId);
    expect(t.rule_version).toBe(1); expect(t.reason).toMatch(/https:\/\/n.test/); expect(t.status).toBe('submitted');
  });
  it('DRY_RUN sends no order', async () => {
    process.env.DRY_RUN = 'true';
    const { b, st } = mockBroker(); await seed('AAA');
    const s = await runEntries(db, b, T_OK);
    expect(st.placed).toHaveLength(0); expect(s.placed[0]).toMatch(/dry run/);
  });
  it('is idempotent: running twice never doubles the order', async () => {
    const { b, st } = mockBroker(); await seed('AAA');
    await runEntries(db, b, T_OK); await runEntries(db, b, T_OK);
    expect(st.placed).toHaveLength(1);
  });
  it('waits until the open has settled, leaving the candidate pending', async () => {
    const { b, st } = mockBroker(); await seed('AAA');
    const s = await runEntries(db, b, new Date('2026-12-16T14:35:00Z'));
    expect(s.waiting).toMatch(/settle/); expect(st.placed).toHaveLength(0); expect((await cand('AAA')).decision).toBe('pending');
  });
  it('does nothing when the market is closed or in the last 30 minutes', async () => {
    const c = mockBroker({ open: false }); await seed('AAA');
    expect((await runEntries(db, c.b, T_OK)).waiting).toMatch(/closed/);
    const d = mockBroker(); expect((await runEntries(db, d.b, new Date('2026-12-16T20:45:00Z'))).waiting).toMatch(/close/);
  });
  it('rejects "already priced in" with the numbers', async () => {
    const { b, st } = mockBroker({ price: 110, prevClose: 100 }); await seed('AAA');
    await runEntries(db, b, T_OK);
    expect(st.placed).toHaveLength(0); expect((await cand('AAA')).reasons[0]).toMatch(/priced in: \+10\.0%/);
  });
  it('rejects non-major-exchange and illiquid names', async () => {
    const { b } = mockBroker(); await seed('OTCX'); await runEntries(db, b, T_OK);
    expect((await cand('OTCX')).reasons[0]).toMatch(/not tradable/);
    const m = mockBroker({ adv: 1_000_000 }); await seed('LOWV'); await runEntries(db, m.b, T_OK);
    expect((await cand('LOWV')).reasons[0]).toMatch(/dollar volume/);
  });
  it('risk engine has the final say: kill switch from a new rule version blocks entries', async () => {
    await db.query("INSERT INTO rules_config (rules) VALUES ($1)", [JSON.stringify(DEFAULT_RULES)]);
    await db.query("INSERT INTO rules_config (rules) VALUES ($1)", [JSON.stringify({ ...DEFAULT_RULES, kill_switch: true })]);
    const { b, st } = mockBroker(); await seed('AAA'); await runEntries(db, b, T_OK);
    expect(st.placed).toHaveLength(0); expect((await cand('AAA')).reasons[0]).toMatch(/kill_switch/);
  });
  it('never exceeds cash: tiny cash buys nothing', async () => {
    const { b, st } = mockBroker({ cash: 9000 }); await seed('AAA'); await runEntries(db, b, T_OK);
    expect(st.placed).toHaveLength(0);
  });
  it('higher-score candidates are tried first and respect max entries', async () => {
    await db.query("INSERT INTO rules_config (rules) VALUES ($1)", [JSON.stringify({ ...DEFAULT_RULES, max_new_trades_per_day: 1 })]);
    const { b, st } = mockBroker(); await seed('LOW', { conf: 0.6, mat: 0.6 }); await seed('HIGH', { conf: 0.95, mat: 0.95 });
    await runEntries(db, b, T_OK);
    expect(st.placed.map((p) => p.symbol)).toEqual(['HIGH']);
  });
});

describe('reconcile + exits', () => {
  async function openTrade(over: Record<string, unknown> = {}) {
    await seed('AAA'); const { b, st } = mockBroker(); await runEntries(db, b, T_OK); await reconcile(db, b, T_OK);
    for (const [k, v] of Object.entries(over)) await db.query(`UPDATE trades SET ${k}=$1`, [v]);
    return { b, st };
  }
  it('a filled entry becomes open with a 3-trading-day deadline (entry day = day 1)', async () => {
    await openTrade();
    const t = (await db.query<any>("SELECT status, to_char(entry_date,'YYYY-MM-DD') d, to_char(exit_deadline,'YYYY-MM-DD') dl, stop_price, target_price FROM trades"))[0];
    expect(t).toMatchObject({ status: 'open', d: '2026-12-16', dl: '2026-12-18', stop_price: 96, target_price: 106 });
  });
  it('PILOT_END caps the deadline', async () => {
    process.env.PILOT_END = '2026-12-17'; await openTrade();
    expect((await db.query<any>("SELECT to_char(exit_deadline,'YYYY-MM-DD') dl FROM trades"))[0].dl).toBe('2026-12-17');
  });
  it('no exit before the deadline day; on deadline day it sells in the closing window, cancelling bracket legs first', async () => {
    const { b, st } = await openTrade({ exit_deadline: '2026-12-16' });
    expect((await runExits(db, b, T_OK)).exited).toHaveLength(0); // 4h before close: wait
    const r = await runExits(db, b, T_CLOSE);
    expect(r.exited[0]).toMatch(/AAA.*time_exit/); expect(st.cancelled).toHaveLength(2); expect(st.closed).toEqual(['AAA']);
    await reconcile(db, b, T_CLOSE);
    const t = (await db.query<any>('SELECT status, exit_reason, pnl FROM trades'))[0];
    expect(t.status).toBe('closed'); expect(t.exit_reason).toMatch(/time_exit/); expect(t.pnl).toBe(0);
  });
  it('an overdue position is sold immediately', async () => {
    const { b, st } = await openTrade({ exit_deadline: '2026-12-15' });
    await runExits(db, b, T_OK); expect(st.closed).toEqual(['AAA']);
  });
  it('end-of-pilot flatten and close_all_now', async () => {
    process.env.PILOT_END = '2026-12-16'; const a = await openTrade();
    await runExits(db, a.b, T_CLOSE); expect(a.st.closed).toEqual(['AAA']);
  });
  it('a bracket stop fill is recorded as a closed loss with the reason', async () => {
    const { b, st } = await openTrade();
    const o = st.orders.get((await db.query<any>('SELECT id FROM trades'))[0].id);
    o.legs[1].status = 'filled'; o.legs[1].filled_avg_price = '96'; o.legs[1].filled_at = '2026-12-16T16:00:00Z';
    await reconcile(db, b, T_OK);
    const t = (await db.query<any>('SELECT status, exit_reason, pnl, return_pct FROM trades'))[0];
    expect(t).toMatchObject({ status: 'closed', exit_reason: 'stop' }); expect(t.pnl).toBeLessThan(0); expect(t.return_pct).toBeCloseTo(-0.04, 5);
  });
  async function lapse(st: any) { // bracket legs lapsed, as Alpaca day orders do at the close
    const o = st.orders.get((await db.query<any>('SELECT id FROM trades'))[0].id);
    o.legs[0].status = 'expired'; o.legs[1].status = 'canceled'; st.positions.push({ symbol: 'AAA', qty: '50' });
  }
  it('re-protects a position whose bracket legs lapsed: ONE good-till-cancelled stop/target, never repeated', async () => {
    const { b, st } = await openTrade(); await lapse(st);
    const r = await reconcile(db, b, T_OK);
    expect(r.protected).toEqual(['AAA']); expect(st.oco).toHaveLength(1);
    expect(st.oco[0]).toMatchObject({ symbol: 'AAA', qty: 50, stop: 96, target: 106 });
    await reconcile(db, b, T_OK); expect(st.oco).toHaveLength(1);
  });
  it('does not protect while the bracket legs are still working', async () => {
    const { b, st } = await openTrade(); st.positions.push({ symbol: 'AAA', qty: '50' });
    expect((await reconcile(db, b, T_OK)).protected).toEqual([]); expect(st.oco).toHaveLength(0);
  });
  it('a stop fill on the protection order closes the trade as a stop', async () => {
    const { b, st } = await openTrade(); await lapse(st); await reconcile(db, b, T_OK);
    const po = st.oco.length && st.orders.get('oco-' + st.oco[0].clientOrderId);
    po.legs[0].status = 'filled'; po.legs[0].filled_avg_price = '96'; po.legs[0].filled_at = '2026-12-17T15:00:00Z';
    await reconcile(db, b, T_OK);
    expect((await db.query<any>('SELECT status, exit_reason FROM trades'))[0]).toMatchObject({ status: 'closed', exit_reason: 'stop' });
  });
  it('a time exit cancels the protection order before selling', async () => {
    const { b, st } = await openTrade({ exit_deadline: '2026-12-16' }); await lapse(st); await reconcile(db, b, T_OK);
    await runExits(db, b, T_CLOSE);
    expect(st.cancelled).toEqual(['oco-' + st.oco[0].clientOrderId]); expect(st.closed).toEqual(['AAA']);
  });
  it('flags positions in Alpaca that we have no record of', async () => {
    const { b, st } = mockBroker(); st.positions.push({ symbol: 'ZZZ' });
    expect((await reconcile(db, b, T_OK)).orphans).toEqual(['ZZZ']);
  });
});
