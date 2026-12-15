import { alpaca } from '../alpaca/client';
import type { RawNewsItem } from './types';

const clean = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

export async function fetchAlpacaNews(sinceIso: string, maxPages = 3): Promise<RawNewsItem[]> {
  const out: RawNewsItem[] = [];
  let token: string | undefined;
  for (let i = 0; i < maxPages; i++) {
    const r = await alpaca.news({ start: sinceIso, limit: 50, pageToken: token });
    for (const n of r.news) {
      if (!n.url || !n.symbols?.length) continue; // we need a clickable link and a ticker
      out.push({
        source: 'alpaca_news', externalId: String(n.id), url: n.url, headline: clean(n.headline),
        summary: clean(n.summary ?? ''), tickers: n.symbols.map((s) => s.toUpperCase()), publishedAt: new Date(n.created_at),
      });
    }
    token = r.next_page_token ?? undefined;
    if (!token) break;
  }
  return out;
}
