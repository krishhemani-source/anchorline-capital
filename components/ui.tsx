import type { ReactNode } from 'react';

export const usd = (n: number | null | undefined, d = 2) => (n == null || Number.isNaN(Number(n)) ? '—' : (Number(n) < 0 ? '-' : '') + '$' + Math.abs(Number(n)).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
export const pct = (n: number | null | undefined, d = 2) => (n == null || Number.isNaN(Number(n)) ? '—' : (Number(n) >= 0 ? '+' : '') + (Number(n) * 100).toFixed(d) + '%');
export const when = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '—');
export const ago = (d: Date | string | null | undefined) => {
  if (!d) return 'never';
  const m = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000));
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};
export const tone = (n: number | null | undefined) => (n == null ? 'text-slate-700' : Number(n) >= 0 ? 'text-emerald-700' : 'text-red-700');

export function Card({ title, children, right }: { title?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      {title && <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold tracking-wide text-slate-700">{title}</h2>{right}</div>}
      {children}
    </section>
  );
}
export function Stat({ label, value, sub, cls = '' }: { label: string; value: ReactNode; sub?: ReactNode; cls?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold ${cls}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}
export function Table({ head, rows, empty = 'Nothing yet.' }: { head: string[]; rows: ReactNode[][]; empty?: string }) {
  if (!rows.length) return <p className="text-sm text-slate-500">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead><tr className="border-b border-slate-200 text-xs uppercase text-slate-500">{head.map((h) => <th key={h} className="px-2 py-2 font-medium">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-slate-100 align-top">{r.map((c, j) => <td key={j} className="px-2 py-2">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
export function Ext({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline decoration-blue-300 underline-offset-2 hover:text-blue-900">{children}</a>;
}
export function Badge({ children, kind = 'gray' }: { children: ReactNode; kind?: 'gray' | 'green' | 'red' | 'amber' | 'blue' }) {
  const c = { gray: 'bg-slate-100 text-slate-700', green: 'bg-emerald-100 text-emerald-800', red: 'bg-red-100 text-red-800', amber: 'bg-amber-100 text-amber-800', blue: 'bg-blue-100 text-blue-800' }[kind];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${c}`}>{children}</span>;
}

/** Dependency-free SVG line chart. Series 1 = portfolio, series 2 (optional) = SPY on the same $100k scale. */
export function Curve({ pts }: { pts: { t: number; v: number; spy: number | null }[] }) {
  if (pts.length < 2) return <p className="text-sm text-slate-500">The equity curve appears after the system records its first data points.</p>;
  const W = 800, H = 220, P = 36;
  const all = pts.flatMap((p) => [p.v, ...(p.spy ? [p.spy] : [])]);
  const lo = Math.min(...all, 100_000) * 0.999, hi = Math.max(...all, 100_000) * 1.001;
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t || t0 + 1;
  const x = (t: number) => P + ((t - t0) / Math.max(1, t1 - t0)) * (W - P - 8);
  const y = (v: number) => H - 22 - ((v - lo) / Math.max(1, hi - lo)) * (H - 40);
  const line = (k: 'v' | 'spy') => pts.filter((p) => p[k] != null).map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p[k] as number).toFixed(1)}`).join(' ');
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Equity curve versus start and SPY">
        <line x1={P} x2={W - 8} y1={y(100_000)} y2={y(100_000)} stroke="#94a3b8" strokeDasharray="4 4" />
        <text x={4} y={y(100_000) + 4} fontSize="10" fill="#64748b">$100k</text>
        <text x={4} y={y(hi) + 10} fontSize="10" fill="#64748b">{usd(hi, 0)}</text>
        <text x={4} y={y(lo)} fontSize="10" fill="#64748b">{usd(lo, 0)}</text>
        {pts.some((p) => p.spy) && <path d={line('spy')} fill="none" stroke="#94a3b8" strokeWidth="1.5" />}
        <path d={line('v')} fill="none" stroke="#1d4ed8" strokeWidth="2.2" />
        <text x={P} y={H - 4} fontSize="10" fill="#64748b">{when(new Date(t0)).slice(0, 16)}</text>
        <text x={W - 8} y={H - 4} fontSize="10" fill="#64748b" textAnchor="end">{when(new Date(t1)).slice(0, 16)}</text>
      </svg>
      <div className="mt-1 flex gap-4 text-xs text-slate-600"><span><span className="inline-block h-2 w-4 rounded bg-blue-700 align-middle" /> Portfolio</span><span><span className="inline-block h-2 w-4 rounded bg-slate-400 align-middle" /> SPY (same $100k start)</span><span>Dashed = starting $100,000</span></div>
    </div>
  );
}
