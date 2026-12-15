// Read-only live check of the Alpaca PAPER connection. Places nothing.
import { alpaca, assertPaper } from '../lib/alpaca/client';
assertPaper();
const c = await alpaca.clock(); console.log('clock: open=%s next_open=%s next_close=%s', c.is_open, c.next_open, c.next_close);
const a = await alpaca.account(); console.log('account: status=%s equity=%s cash=%s multiplier=%s trading_blocked=%s', a.status, a.equity, a.cash, a.multiplier, a.trading_blocked);
console.log('positions:', (await alpaca.positions()).length, '| open orders:', (await alpaca.orders('open')).length);
const cal = await alpaca.calendar('2026-12-14', '2026-12-24'); console.log('calendar:', cal.map((d) => d.date + ' ' + d.open + '-' + d.close).join(', '));
const s = await alpaca.snapshots(['SPY', 'AAPL']); console.log('snapshots: SPY=%s AAPL=%s', s.SPY?.latestTrade?.p, s.AAPL?.latestTrade?.p);
const asset = await alpaca.asset('AAPL'); console.log('asset AAPL:', asset?.exchange, asset?.tradable);
const bars = await alpaca.bars('AAPL', 5, 'sip').then((b) => 'sip ok ' + b.length).catch((e) => 'sip FAILED: ' + String(e.message).slice(0, 80)); console.log('bars:', bars);
const n = await alpaca.news({ start: new Date(Date.now() - 24 * 3600e3).toISOString(), limit: 5 }); console.log('news items:', n.news.length, '| first:', n.news[0]?.headline?.slice(0, 80), n.news[0]?.url);
