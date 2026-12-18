// Alpaca PAPER client. Alpaca is the source of truth for money.
const PAPER = 'https://paper-api.alpaca.markets';
const DATA = 'https://data.alpaca.markets';

/** Refuses to run anything unless the base URL is exactly the paper endpoint. */
export function assertPaper(): void {
  const base = (process.env.ALPACA_BASE_URL ?? PAPER).replace(/\/+$/, '').replace(/\/v2$/, '');
  if (base !== PAPER) throw new Error(`REFUSING TO RUN: ALPACA_BASE_URL must be ${PAPER} (paper only). Got ${base}`);
}

function headers(): Record<string, string> {
  const id = process.env.ALPACA_API_KEY_ID?.trim(), secret = process.env.ALPACA_API_SECRET?.trim();
  if (!id || !secret) throw new Error('ALPACA_API_KEY_ID / ALPACA_API_SECRET not set');
  return { 'APCA-API-KEY-ID': id, 'APCA-API-SECRET-KEY': secret, 'Content-Type': 'application/json' };
}

async function call<T>(base: string, path: string, init: RequestInit = {}): Promise<T> {
  assertPaper();
  const res = await fetch(base + path, { ...init, headers: { ...headers(), ...(init.headers ?? {}) }, signal: AbortSignal.timeout(15_000) });
  const text = await res.text();
  if (!res.ok) throw new AlpacaError(res.status, `${init.method ?? 'GET'} ${path} -> ${res.status} ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : {}) as T;
}
export class AlpacaError extends Error { constructor(public status: number, m: string) { super(m); } }

export interface Clock { is_open: boolean; next_open: string; next_close: string; timestamp: string }
export interface Account { equity: string; cash: string; buying_power: string; last_equity: string; status: string; trading_blocked: boolean; multiplier: string }
export interface Position { symbol: string; qty: string; avg_entry_price: string; market_value: string; current_price: string; unrealized_pl: string }
export interface Order {
  id: string; client_order_id: string; symbol: string; side: string; status: string; qty: string; filled_qty: string;
  filled_avg_price: string | null; filled_at: string | null; order_class?: string; type?: string; limit_price?: string | null; stop_price?: string | null; legs?: Order[] | null; submitted_at: string;
}
export interface Asset { symbol: string; tradable: boolean; exchange: string; status: string; shortable: boolean; class: string }
export interface CalendarDay { date: string; open: string; close: string }

const t = <T,>(path: string, init?: RequestInit) => call<T>(PAPER, path, init);
const d = <T,>(path: string) => call<T>(DATA, path);

export const alpaca = {
  clock: () => t<Clock>('/v2/clock'),
  calendar: (start: string, end: string) => t<CalendarDay[]>(`/v2/calendar?start=${start}&end=${end}`),
  account: () => t<Account>('/v2/account'),
  positions: () => t<Position[]>('/v2/positions'),
  orders: (status = 'all', after?: string) => t<Order[]>(`/v2/orders?status=${status}&limit=200&nested=true&direction=desc${after ? `&after=${after}` : ''}`),
  orderByClientId: (cid: string) => t<Order>(`/v2/orders:by_client_order_id?client_order_id=${encodeURIComponent(cid)}`).catch((e) => (e instanceof AlpacaError && e.status === 404 ? null : Promise.reject(e))),
  asset: (sym: string) => t<Asset>(`/v2/assets/${encodeURIComponent(sym)}`).catch((e) => (e instanceof AlpacaError && e.status === 404 ? null : Promise.reject(e))),
  orderById: (id: string) => t<Order>(`/v2/orders/${id}?nested=true`),
  cancelOrder: (id: string) => t<unknown>(`/v2/orders/${id}`, { method: 'DELETE' }),
  closePosition: (sym: string) => t<Order>(`/v2/positions/${encodeURIComponent(sym)}`, { method: 'DELETE' }),
  /** Long-only whole-share bracket BUY. client_order_id = our trade id. */
  placeBracketBuy(p: { symbol: string; qty: number; clientOrderId: string; stop: number; target: number }) {
    if (!Number.isInteger(p.qty) || p.qty < 1) throw new Error('qty must be a whole number >= 1');
    return t<Order>('/v2/orders', {
      method: 'POST',
      body: JSON.stringify({
        symbol: p.symbol, qty: String(p.qty), side: 'buy', type: 'market', time_in_force: 'gtc', // legs inherit this: 'day' let the stop/target lapse at the first close
        order_class: 'bracket', client_order_id: p.clientOrderId,
        take_profit: { limit_price: p.target.toFixed(2) }, stop_loss: { stop_price: p.stop.toFixed(2) },
      }),
    });
  },
  /** Stop + target for an EXISTING long position (one-cancels-other, good-till-cancelled). Used to re-protect a position whose bracket legs lapsed. */
  placeOcoSell(p: { symbol: string; qty: number; clientOrderId: string; stop: number; target: number }) {
    return t<Order>('/v2/orders', {
      method: 'POST',
      body: JSON.stringify({
        symbol: p.symbol, qty: String(p.qty), side: 'sell', type: 'limit', time_in_force: 'gtc', order_class: 'oco', client_order_id: p.clientOrderId,
        take_profit: { limit_price: p.target.toFixed(2) }, stop_loss: { stop_price: p.stop.toFixed(2) },
      }),
    });
  },
  /** Latest trade + prior close + avg volume proxy from snapshots. */
  async snapshots(symbols: string[]) {
    if (!symbols.length) return {} as Record<string, Snapshot>;
    return d<Record<string, Snapshot>>(`/v2/stocks/snapshots?symbols=${symbols.join(',')}&feed=iex`);
  },
  async bars(symbol: string, days = 20, feed = 'sip') {
    const start = new Date(Date.now() - (days + 10) * 86400_000).toISOString().slice(0, 10);
    const r = await d<{ bars: { c: number; v: number; t: string }[] | null }>(`/v2/stocks/${symbol}/bars?timeframe=1Day&start=${start}&limit=${days}&feed=${feed}&adjustment=raw`);
    return r.bars ?? [];
  },
  async news(p: { start: string; limit?: number; pageToken?: string }) {
    const q = new URLSearchParams({ start: p.start, limit: String(p.limit ?? 50), sort: 'desc', include_content: 'false' });
    if (p.pageToken) q.set('page_token', p.pageToken);
    return d<{ news: AlpacaNewsItem[]; next_page_token?: string | null }>(`/v1beta1/news?${q}`);
  },
};

export interface Snapshot {
  latestTrade?: { p: number; t: string }; dailyBar?: { c: number; o: number; v: number }; prevDailyBar?: { c: number; v: number };
}
export interface AlpacaNewsItem {
  id: number; headline: string; summary: string; author: string; created_at: string; updated_at: string;
  url: string | null; symbols: string[]; source: string;
}
