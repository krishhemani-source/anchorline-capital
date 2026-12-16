import type { ReactNode } from 'react';
import Link from 'next/link';

/* ---------- formatters ---------- */
export const usd = (n: number | null | undefined, d = 2) => (n == null || Number.isNaN(Number(n)) ? '—' : (Number(n) < 0 ? '-' : '') + '$' + Math.abs(Number(n)).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
export const pct = (n: number | null | undefined, d = 2) => (n == null || Number.isNaN(Number(n)) ? '—' : (Number(n) >= 0 ? '+' : '') + (Number(n) * 100).toFixed(d) + '%');
export const when = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '—');
export const ago = (d: Date | string | null | undefined) => {
  if (!d) return 'never';
  const m = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000));
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};
export const tone = (n: number | null | undefined) => (n == null ? 'text-mute' : Number(n) > 0 ? 'text-up' : Number(n) < 0 ? 'text-down' : 'text-ink');
export const arrow = (n: number | null | undefined) => (n == null || Number(n) === 0 ? '■' : Number(n) > 0 ? '▲' : '▼');

/* ---------- layout primitives ---------- */
export function Panel({ title, kicker, right, children, id, className = '' }: { title?: string; kicker?: string; right?: ReactNode; children: ReactNode; id?: string; className?: string }) {
  return (
    <section id={id} aria-labelledby={id ? id + '-h' : undefined} className={`fade-in rounded-2xl border border-line bg-panel/85 p-5 shadow-[0_1px_0_rgba(255,255,255,.04)_inset,0_18px_40px_-24px_rgba(0,0,0,.8)] backdrop-blur ${className}`}>
      {(title || right) && (
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            {kicker && <div className="text-[11px] font-semibold uppercase tracking-[.14em] text-brand">{kicker}</div>}
            {title && <h2 id={id ? id + '-h' : undefined} className="text-base font-semibold text-ink sm:text-lg">{title}</h2>}
          </div>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Kpi({ label, value, sub, cls = '', hint }: { label: string; value: ReactNode; sub?: ReactNode; cls?: string; hint?: string }) {
  return (
    <div className="fade-in min-w-0 rounded-2xl border border-line bg-panel/85 p-4">
      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[.12em] text-mute"><span>{label}</span>{hint && <span title={hint} aria-label={hint} className="cursor-help rounded-full border border-line px-1.5 text-[10px] normal-case tracking-normal">?</span>}</div>
      <div className={`num mt-1.5 break-words text-xl font-semibold tracking-tight sm:text-2xl ${cls}`}>{value}</div>
      {sub && <div className="mt-1 text-xs text-mute">{sub}</div>}
    </div>
  );
}

export type PillKind = 'gray' | 'green' | 'red' | 'amber' | 'blue' | 'violet';
export function Pill({ children, kind = 'gray', dot = false }: { children: ReactNode; kind?: PillKind; dot?: boolean }) {
  const c = { gray: 'bg-white/5 text-mute border-line', green: 'bg-up/10 text-up border-up/30', red: 'bg-down/10 text-down border-down/30', amber: 'bg-warn/10 text-warn border-warn/30', blue: 'bg-info/10 text-info border-info/30', violet: 'bg-brand/10 text-brand border-brand/30' }[kind];
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${c}`}>{dot && <span aria-hidden className="pulse-dot h-1.5 w-1.5 rounded-full bg-current" />}{children}</span>;
}
export const Badge = Pill;

export function Ext({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-info underline decoration-info/30 underline-offset-2 hover:decoration-info">{children}<span aria-hidden className="text-[10px]">↗</span><span className="sr-only"> (opens in a new tab)</span></a>;
}

export function Empty({ title, children, icon = '◌' }: { title: string; children?: ReactNode; icon?: string }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-panel2/40 px-5 py-8 text-center">
      <div aria-hidden className="mx-auto mb-2 grid h-10 w-10 place-items-center rounded-full border border-line text-lg text-brand">{icon}</div>
      <div className="font-medium text-ink">{title}</div>
      {children && <p className="mx-auto mt-1 max-w-xl text-sm text-mute">{children}</p>}
    </div>
  );
}

export function Table({ caption, head, rows, empty = 'Nothing yet.', emptyHint }: { caption: string; head: string[]; rows: ReactNode[][]; empty?: string; emptyHint?: ReactNode }) {
  if (!rows.length) return <Empty title={empty}>{emptyHint}</Empty>;
  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="w-full min-w-[640px] text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-panel2/70"><tr className="text-[11px] uppercase tracking-wider text-mute">{head.map((h) => <th key={h} scope="col" className="px-3 py-2.5 font-semibold">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line/70">{rows.map((r, i) => <tr key={i} className="align-top transition-colors hover:bg-white/[.03]">{r.map((c, j) => <td key={j} className="num px-3 py-3 text-ink">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function Meter({ value, max = 1, kind = 'violet', label }: { value: number; max?: number; kind?: 'violet' | 'green' | 'amber' | 'red'; label: string }) {
  const p = Math.max(0, Math.min(100, (value / max) * 100));
  const c = { violet: 'bg-brand', green: 'bg-up', amber: 'bg-warn', red: 'bg-down' }[kind];
  return <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Number(value.toFixed(2))} className="h-2 w-full overflow-hidden rounded-full bg-white/10"><div className={`h-full rounded-full ${c}`} style={{ width: `${p}%` }} /></div>;
}

export function Ring({ value, max, label, sub }: { value: number; max: number; label: string; sub?: string }) {
  const r = 52, c = 2 * Math.PI * r, p = Math.max(0, Math.min(1, value / max));
  return (
    <div className="relative grid place-items-center" role="img" aria-label={`${label}: ${value} of ${max}. ${sub ?? ''}`}>
      <svg width="140" height="140" viewBox="0 0 140 140" aria-hidden>
        <defs><linearGradient id="ringg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8b9bff" /><stop offset="1" stopColor="#22d3ee" /></linearGradient></defs>
        <circle cx="70" cy="70" r={r} fill="none" className="stroke-ink/10" strokeWidth="11" />
        <circle cx="70" cy="70" r={r} fill="none" stroke="url(#ringg)" strokeWidth="11" strokeLinecap="round" strokeDasharray={`${c * p} ${c}`} transform="rotate(-90 70 70)" />
      </svg>
      <div className="absolute text-center"><div className="num text-3xl font-semibold">{value}<span className="text-lg text-mute"> / {max}</span></div><div className="text-[11px] uppercase tracking-wider text-mute">{label}</div></div>
    </div>
  );
}

export function Tabs({ base, items, active }: { base: string; items: { key: string; label: string; count?: number | string }[]; active: string }) {
  return (
    <nav aria-label="Sections" className="-mx-1 overflow-x-auto pb-1">
      <ul className="flex min-w-max gap-1 rounded-xl border border-line bg-panel/70 p-1">
        {items.map((t) => {
          const on = t.key === active;
          return (
            <li key={t.key}>
              <Link href={`${base}?tab=${t.key}`} aria-current={on ? 'page' : undefined} className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${on ? 'bg-brand/20 text-ink ring-1 ring-brand/50' : 'text-mute hover:bg-white/5 hover:text-ink'}`}>
                {t.label}{t.count != null && <span className="num rounded-md bg-white/10 px-1.5 text-[11px]">{t.count}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/* ---------- equity curve (dependency-free SVG) ---------- */
export function Curve({ pts, height = 300 }: { pts: { t: number; v: number; spy: number | null }[]; height?: number }) {
  const W = 900, H = height, L = 64, R = 18, T = 16, B = 34;
  const base = 100_000;
  if (pts.length < 2) {
    const y = H / 2;
    return (
      <div>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Equity curve: no data points yet. Portfolio is at its starting value of $100,000.">
          <line x1={L} x2={W - R} y1={y} y2={y} className="stroke-brand" strokeWidth="2" strokeDasharray="6 6" opacity=".7" />
          <text x={L} y={y - 10} fontSize="13" className="fill-mute">Starting capital $100,000</text>
          <text x={W / 2} y={y + 44} fontSize="14" textAnchor="middle" className="fill-mute">The curve draws itself as the system records equity every few minutes during market hours.</text>
        </svg>
      </div>
    );
  }
  const all = pts.flatMap((p) => [p.v, ...(p.spy ? [p.spy] : [])]);
  const lo0 = Math.min(...all, base), hi0 = Math.max(...all, base), pad = Math.max((hi0 - lo0) * 0.12, 120);
  const lo = lo0 - pad, hi = hi0 + pad;
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t || t0 + 1;
  const x = (t: number) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - lo) / Math.max(1, hi - lo)) * (H - T - B);
  const path = (k: 'v' | 'spy') => pts.filter((p) => p[k] != null).map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p[k] as number).toFixed(1)}`).join(' ');
  const area = `${path('v')} L${x(t1).toFixed(1)},${(H - B).toFixed(1)} L${x(t0).toFixed(1)},${(H - B).toFixed(1)} Z`;
  const last = pts[pts.length - 1], up = last.v >= base;
  const col = up ? 'var(--color-up)' : 'var(--color-down)';
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => lo + (hi - lo) * f);
  const d = (t: number) => new Date(t).toISOString().slice(5, 16).replace('T', ' ');
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Equity curve from ${usd(pts[0].v, 0)} to ${usd(last.v, 0)}, ${pct(last.v / base - 1)} since start.`}>
        <defs><linearGradient id="eqfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: col }} stopOpacity=".32" /><stop offset="1" style={{ stopColor: col }} stopOpacity="0" /></linearGradient></defs>
        {ticks.map((v, i) => (<g key={i}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="stroke-ink/10" /><text x={L - 8} y={y(v) + 4} fontSize="11" textAnchor="end" className="fill-mute">{usd(v, 0)}</text></g>))}
        <line x1={L} x2={W - R} y1={y(base)} y2={y(base)} className="stroke-brand" strokeDasharray="5 5" opacity=".8" />
        <text x={W - R} y={y(base) - 6} fontSize="11" textAnchor="end" className="fill-brand">start $100k</text>
        <path d={area} fill="url(#eqfill)" />
        {pts.some((p) => p.spy) && <path d={path('spy')} fill="none" className="stroke-info" strokeWidth="1.6" strokeDasharray="4 4" opacity=".9" />}
        <path d={path('v')} fill="none" style={{ stroke: col }} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(last.t)} cy={y(last.v)} r="5" style={{ fill: col }} /><circle cx={x(last.t)} cy={y(last.v)} r="10" style={{ fill: col }} opacity=".2" />
        <text x={L} y={H - 10} fontSize="11" className="fill-mute">{d(t0)} UTC</text>
        <text x={W - R} y={H - 10} fontSize="11" textAnchor="end" className="fill-mute">{d(t1)} UTC</text>
      </svg>
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-mute">
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-0.5 w-5" style={{ background: col }} />Portfolio (Alpaca equity)</span>
        {pts.some((p) => p.spy) && <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-0.5 w-5 border-t-2 border-dashed border-info" />SPY (same $100k)</span>}
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-0.5 w-5 border-t-2 border-dashed border-brand" />Starting capital</span>
      </div>
    </div>
  );
}

/* ---------- rubric verdict chip ---------- */
export type Verdict = 'verified' | 'guarded' | 'progress' | 'attention';
export function VerdictChip({ v }: { v: Verdict }) {
  const m = { verified: ['green', '✓ Verified by data'], guarded: ['blue', '⛨ Enforced by code · awaiting data'], progress: ['amber', '◔ In progress'], attention: ['red', '! Needs attention'] }[v] as [PillKind, string];
  return <Pill kind={m[0]}>{m[1]}</Pill>;
}
