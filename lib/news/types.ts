export type SourceId = 'alpaca_news' | 'sec_edgar';
export interface RawNewsItem {
  source: SourceId; externalId: string; url: string; headline: string; summary: string;
  tickers: string[]; publishedAt: Date; dbId?: number;
}
export const EVENT_TYPES = ['earnings', 'guidance', 'fda_regulatory', 'm_and_a', 'contract', 'buyback_dividend', 'analyst_action', 'exec_change', 'legal', 'other_material'] as const;
export type EventType = (typeof EVENT_TYPES)[number];
