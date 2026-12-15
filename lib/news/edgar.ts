// SEC EDGAR "current events" Atom feed for 8-K filings (primary source). SEC requires a contact User-Agent.
import { XMLParser } from 'fast-xml-parser';
import type { RawNewsItem } from './types';

const FEED = 'https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=8-K&company=&dateb=&owner=include&count=60&output=atom';
const TICKERS = 'https://www.sec.gov/files/company_tickers.json';

function ua(): string {
  const v = process.env.SEC_USER_AGENT?.trim();
  if (!v) throw new Error('SEC_USER_AGENT must be set, e.g. "Anchorline Pilot contact@example.com" (SEC requirement)');
  return v;
}

let cikMap: Map<string, string> | null = null;
async function cikToTicker(): Promise<Map<string, string>> {
  if (cikMap) return cikMap;
  const r = await fetch(TICKERS, { headers: { 'User-Agent': ua() }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`SEC tickers ${r.status}`);
  const j = (await r.json()) as Record<string, { cik_str: number; ticker: string }>;
  cikMap = new Map(Object.values(j).map((x) => [String(x.cik_str).padStart(10, '0'), x.ticker.toUpperCase()]));
  return cikMap;
}

// 8-K item numbers that can plausibly move a stock.
const MATERIAL_ITEMS: Record<string, string> = {
  '1.01': 'entry into a material agreement', '2.01': 'completion of an acquisition or disposition', '2.02': 'results of operations (earnings)',
  '5.02': 'executive or director change', '7.01': 'Regulation FD disclosure', '8.01': 'other material event', '1.02': 'termination of a material agreement',
};

export function parseEdgarAtom(xml: string, map: Map<string, string>): RawNewsItem[] {
  const p = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });
  const feed = p.parse(xml)?.feed;
  const entries = [feed?.entry ?? []].flat();
  const out: RawNewsItem[] = [];
  for (const e of entries) {
    const link: string = [e.link].flat()[0]?.['@_href'] ?? '';
    const title: string = String(e.title ?? '');
    const summary = String(e.summary?.['#text'] ?? e.summary ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const m = link.match(/\/data\/(\d+)\//);
    const ticker = m ? map.get(m[1].padStart(10, '0')) : undefined;
    if (!ticker || !link) continue;
    const items = [...summary.matchAll(/Item\s+(\d\.\d{2})/g)].map((x) => x[1]);
    const material = items.filter((i) => MATERIAL_ITEMS[i]);
    if (!material.length) continue;
    const idm = String(e.id ?? link).match(/accession-number=([\d-]+)/);
    out.push({
      source: 'sec_edgar', externalId: idm?.[1] ?? link, url: link,
      headline: `${title.replace(/^8-K\s*-\s*/, '')}: 8-K ${material.map((i) => `Item ${i} (${MATERIAL_ITEMS[i]})`).join(', ')}`,
      summary: summary.slice(0, 600), tickers: [ticker], publishedAt: new Date(e.updated ?? Date.now()),
    });
  }
  return out;
}

export async function fetchEdgar8K(): Promise<RawNewsItem[]> {
  const r = await fetch(FEED, { headers: { 'User-Agent': ua(), Accept: 'application/atom+xml' }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`EDGAR feed ${r.status}`);
  return parseEdgarAtom(await r.text(), await cikToTicker());
}
