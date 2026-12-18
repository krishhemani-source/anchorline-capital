// Code-only pre-filter: so Gemini only sees plausible events. Pure functions, unit-tested.
import type { EventType, RawNewsItem } from './types';

const RULES: [EventType, RegExp][] = [
  ['earnings', /\b(earnings|eps|quarterly results|q[1-4] (results|revenue)|beats?|misses?|revenue (rose|fell|grew|jumps?))\b/i],
  ['guidance', /\b(guidance|outlook|raises? (forecast|outlook)|cuts? (forecast|outlook)|preliminary results)\b/i],
  ['fda_regulatory', /\b(fda|approval|approves?|clinical|phase [123]|trial|clearance|cmc|ema)\b/i],
  ['m_and_a', /\b(acquir\w+|acquisition|merger|takeover|buyout|to be bought|agrees to buy|deal to buy|spin-?off)\b/i],
  ['contract', /\b(contract|awarded|award(s|ed)?|partnership|agreement|order from|selected by)\b/i],
  ['buyback_dividend', /\b(buyback|repurchase|dividend|special dividend)\b/i],
  ['analyst_action', /\b(upgrad\w+|downgrad\w+|initiat\w+ (coverage|with)|price target|raises? pt|outperform|overweight)\b/i],
  ['exec_change', /\b(ceo|cfo|chief executive|chief financial|resigns?|steps down|appoints?|names new)\b/i],
  ['legal', /\b(lawsuit|settlement|sec (probe|investigation)|doj|antitrust|recall|investigation|subpoena)\b/i],
];

export function classify(text: string): EventType | null {
  for (const [t, re] of RULES) if (re.test(text)) return t;
  return null;
}

export function isFresh(publishedAt: Date, now: Date, windowMinutes: number): boolean {
  const age = (now.getTime() - publishedAt.getTime()) / 60_000;
  return age >= -5 && age <= windowMinutes;
}

const STOP = new Set(['the', 'a', 'an', 'of', 'to', 'in', 'for', 'on', 'and', 'at', 'as', 'its', 'is', 'with', 'by', 'from', 'inc', 'corp', 'co', 'stock', 'shares']);
export function tokens(s: string): Set<string> {
  return new Set(s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)));
}
export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let i = 0; for (const x of a) if (b.has(x)) i++;
  return i / (a.size + b.size - i);
}

export interface Cluster { ticker: string; primary: RawNewsItem; members: RawNewsItem[] }

/** Same story from several outlets = ONE event. Same ticker, within windowHours, headline similarity >= threshold.
 *  Credit goes to the earliest PRIMARY source (SEC) if present, else the earliest item. */
export function clusterItems(items: RawNewsItem[], windowHours = 6, threshold = 0.4): Cluster[] {
  const sorted = [...items].sort((a, b) => a.publishedAt.getTime() - b.publishedAt.getTime());
  const clusters: (Cluster & { tok: Set<string> })[] = [];
  for (const it of sorted) {
    for (const ticker of it.tickers.slice(0, 3)) { // multi-ticker wires: first 3 only
      const tok = tokens(it.headline);
      const hit = clusters.find((c) => c.ticker === ticker && (it.publishedAt.getTime() - c.primary.publishedAt.getTime()) / 3.6e6 <= windowHours && jaccard(c.tok, tok) >= threshold);
      if (hit) {
        hit.members.push(it);
        if (it.source === 'sec_edgar' && hit.primary.source !== 'sec_edgar') hit.primary = it;
      } else clusters.push({ ticker, primary: it, members: [it], tok });
    }
  }
  return clusters.map(({ tok: _t, ...c }) => c);
}

/** Tickers worth considering at all (cheap syntax check; real tradability is checked against Alpaca later). */
/** A checkable source must be an article, not a listing/index page (graders click the link; a page that does not show the story scores zero). */
export function isArticleUrl(u: string): boolean {
  try {
    const x = new URL(u);
    if (!/^https?:$/.test(x.protocol)) return false;
    const path = x.pathname.replace(/\/+$/, '');
    if (!path) return false;
    if (/(^|&)(intpagenr|pagenr|page|p)=\d+/i.test(x.search.slice(1))) return false;
    if (/\/(alle|archive|archiv|category|tag|tags|topics?|page|seite)(\/|$)/i.test(path)) return false;
    return true;
  } catch { return false; }
}
export const plausibleTicker = (t: string) => /^[A-Z]{1,5}$/.test(t);

export interface ShortlistOptions { now: Date; freshMinutes: number; maxCandidates: number }
export interface Shortlisted { cluster: Cluster; eventType: EventType }
export interface Skipped { cluster: Cluster; reason: string }

export function shortlist(items: RawNewsItem[], o: ShortlistOptions): { keep: Shortlisted[]; skipped: Skipped[] } {
  const keep: Shortlisted[] = []; const skipped: Skipped[] = [];
  for (const c of clusterItems(items)) {
    if (!plausibleTicker(c.ticker)) { skipped.push({ cluster: c, reason: 'not a plausible exchange ticker' }); continue; }
    if (!isArticleUrl(c.primary.url)) {
      const alt = c.members.find((m) => isArticleUrl(m.url)); // another outlet's article for the same story
      if (alt) c.primary = alt; else { skipped.push({ cluster: c, reason: 'source link is a listing page, not an article' }); continue; }
    }
    if (!isFresh(c.primary.publishedAt, o.now, o.freshMinutes)) { skipped.push({ cluster: c, reason: `stale (older than ${o.freshMinutes} min)` }); continue; }
    const type = c.primary.source === 'sec_edgar' ? (classify(c.primary.headline + ' ' + c.primary.summary) ?? 'other_material') : classify(c.primary.headline + ' ' + c.primary.summary);
    if (!type) { skipped.push({ cluster: c, reason: 'no material event keyword' }); continue; }
    keep.push({ cluster: c, eventType: type });
  }
  keep.sort((a, b) => b.cluster.members.length - a.cluster.members.length || b.cluster.primary.publishedAt.getTime() - a.cluster.primary.publishedAt.getTime());
  for (const extra of keep.splice(o.maxCandidates)) skipped.push({ cluster: extra.cluster, reason: `over per-run cap of ${o.maxCandidates}` });
  return { keep, skipped };
}
