import { describe, it, expect } from 'vitest';
import { classify, clusterItems, isFresh, shortlist } from '@/lib/news/prefilter';
import { parseEdgarAtom } from '@/lib/news/edgar';
import type { RawNewsItem } from '@/lib/news/types';
import { assertPaper } from '@/lib/alpaca/client';

const now = new Date('2026-12-16T13:00:00Z');
const item = (o: Partial<RawNewsItem>): RawNewsItem => ({
  source: 'alpaca_news', externalId: String(Math.random()), url: 'https://x.test/1', headline: 'h', summary: '', tickers: ['ACME'],
  publishedAt: new Date('2026-12-16T12:00:00Z'), ...o,
});

describe('classify', () => {
  it('finds material events', () => {
    expect(classify('Acme beats Q3 earnings estimates')).toBe('earnings');
    expect(classify('FDA approves Acme drug')).toBe('fda_regulatory');
    expect(classify('Acme to acquire Beta in $2B deal')).toBe('m_and_a');
  });
  it('ignores fluff', () => expect(classify('5 stocks to watch this week')).toBeNull());
});
describe('freshness', () => {
  it('keeps recent, drops old', () => {
    expect(isFresh(new Date('2026-12-16T12:00:00Z'), now, 18 * 60)).toBe(true);
    expect(isFresh(new Date('2026-12-14T12:00:00Z'), now, 18 * 60)).toBe(false);
  });
});
describe('dedup clustering', () => {
  it('merges the same story from several outlets and credits the SEC filing', () => {
    const a = item({ headline: 'Acme Corp raises full-year guidance after strong demand', publishedAt: new Date('2026-12-16T11:00:00Z') });
    const b = item({ headline: 'Acme raises full-year guidance on strong demand', publishedAt: new Date('2026-12-16T11:20:00Z') });
    const c = item({ source: 'sec_edgar', headline: 'Acme Corp raises full-year guidance strong demand 8-K', publishedAt: new Date('2026-12-16T11:30:00Z') });
    const cl = clusterItems([a, b, c]);
    expect(cl).toHaveLength(1);
    expect(cl[0].members).toHaveLength(3);
    expect(cl[0].primary.source).toBe('sec_edgar');
  });
  it('keeps different stories apart', () => {
    const cl = clusterItems([item({ headline: 'Acme beats earnings' }), item({ headline: 'Acme CEO resigns unexpectedly' })]);
    expect(cl).toHaveLength(2);
  });
});
describe('shortlist', () => {
  it('logs a reason for every skipped item and respects the cap', () => {
    const items = [
      item({ headline: 'Acme beats earnings', tickers: ['AAA'] }), item({ headline: 'Beta wins big contract award', tickers: ['BBB'] }),
      item({ headline: 'Ten stocks to watch', tickers: ['CCC'] }), item({ headline: 'Old earnings beat', tickers: ['DDD'], publishedAt: new Date('2026-12-10T00:00:00Z') }),
    ];
    const r = shortlist(items, { now, freshMinutes: 18 * 60, maxCandidates: 1 });
    expect(r.keep).toHaveLength(1);
    expect(r.skipped.map((s) => s.reason).join('|')).toMatch(/keyword/);
    expect(r.skipped.map((s) => s.reason).join('|')).toMatch(/stale/);
    expect(r.skipped.map((s) => s.reason).join('|')).toMatch(/cap/);
  });
});
describe('EDGAR parse', () => {
  it('maps CIK to ticker and keeps material 8-K items only', () => {
    const xml = `<feed><entry><title>8-K - Acme Corp (0000001234) (Filer)</title><link href="https://www.sec.gov/Archives/edgar/data/1234/000000123426000001/0000001234-26-000001-index.htm"/>
      <summary>&lt;b&gt;Filed:&lt;/b&gt; 2026-12-16 &lt;b&gt;AccNo:&lt;/b&gt; 0000001234-26-000001 Item 2.02: Results of Operations</summary>
      <updated>2026-12-16T12:00:00Z</updated><id>urn:tag:sec.gov,2008:accession-number=0000001234-26-000001</id></entry>
      <entry><title>8-K - Dull Co (0000009999) (Filer)</title><link href="https://www.sec.gov/Archives/edgar/data/9999/x/y-index.htm"/><summary>Item 9.01 Exhibits</summary><updated>2026-12-16T12:00:00Z</updated><id>a</id></entry></feed>`;
    const out = parseEdgarAtom(xml, new Map([['0000001234', 'ACME'], ['0000009999', 'DULL']]));
    expect(out).toHaveLength(1);
    expect(out[0].tickers).toEqual(['ACME']);
    expect(out[0].headline).toMatch(/Item 2.02/);
  });
});
describe('paper-only guard', () => {
  it('refuses a live URL', () => {
    process.env.ALPACA_BASE_URL = 'https://api.alpaca.markets';
    expect(() => assertPaper()).toThrow(/paper only/);
    process.env.ALPACA_BASE_URL = 'https://paper-api.alpaca.markets';
    expect(() => assertPaper()).not.toThrow();
  });
});
