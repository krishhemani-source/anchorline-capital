// One-share paper bracket test: confirms the new GTC bracket is accepted and its legs inherit GTC, then cancels it. Paper only (assertPaper guards the client).
import { alpaca } from '../lib/alpaca/client';
const sym = 'F';
const snap = (await alpaca.snapshots([sym]))[sym];
const px = snap?.latestTrade?.p ?? snap?.prevDailyBar?.c;
if (!px) { console.log('no price'); process.exit(1); }
const cid = 'TEST-GTC-' + Date.now();
const o = await alpaca.placeBracketBuy({ symbol: sym, qty: 1, clientOrderId: cid, stop: Math.round(px * 0.96 * 100) / 100, target: Math.round(px * 1.06 * 100) / 100 });
const got = await alpaca.orderById(o.id);
console.log('placed', got.symbol, got.side, got.status, 'order_class', got.order_class, 'tif', (got as any).time_in_force);
for (const l of got.legs ?? []) console.log('  leg', l.type, l.status, 'tif', (l as any).time_in_force);
await alpaca.cancelOrder(o.id);
await new Promise((r) => setTimeout(r, 1500));
const after = await alpaca.orderById(o.id);
console.log('after cancel:', after.status, (after.legs ?? []).map((l) => l.status).join(','));
process.exit(0);
