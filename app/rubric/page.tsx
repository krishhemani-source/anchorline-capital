import Link from 'next/link';
import { rubric } from '@/lib/dashboard/rubric';
import { Panel, Pill, VerdictChip } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function Rubric() {
  const r = await rubric();
  return (
    <div className="space-y-7">
      <header className="fade-in">
        <Link href="/" className="text-sm text-info underline underline-offset-2">← Mission control</Link>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Rubric scorecard</h1>
        <p className="mt-2 max-w-3xl text-[15px] leading-relaxed text-mute">Each pilot rule and each graded quality, with the live evidence behind it and the file that enforces it. Nothing here is hard-coded as &ldquo;passed&rdquo;: a rule turns <b className="text-up">verified</b> only when the data proves it, and shows <b className="text-down">needs attention</b> the moment a breach appears.</p>
        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          <Pill kind="green">✓ {r.counts.verified} verified by data</Pill><Pill kind="blue">⛨ {r.counts.guarded} enforced by code, awaiting data</Pill><Pill kind="amber">◔ {r.counts.progress} in progress</Pill><Pill kind={r.counts.attention ? 'red' : 'gray'}>! {r.counts.attention} need attention</Pill>
        </div>
      </header>

      <Panel kicker="The nine pilot rules" title="Rules, evidence and enforcement" id="rules">
        <ol className="space-y-3">
          {r.items.map((i) => (
            <li key={i.n} className="grid gap-3 rounded-xl border border-line bg-panel2/50 p-4 md:grid-cols-[2.2rem_1.4fr_1fr]">
              <div className="grid h-8 w-8 place-items-center rounded-full bg-brand/20 text-sm font-bold text-brand">{i.n}</div>
              <div>
                <h3 className="font-semibold">{i.title}</h3>
                <p className="mt-0.5 text-sm text-mute">{i.rule}</p>
                <p className="mt-2 text-sm leading-relaxed">{i.evidence}</p>
                <p className="mt-2 text-xs text-mute">Enforced in <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px] text-ink">{i.where}</code></p>
              </div>
              <div className="md:text-right"><VerdictChip v={i.verdict} /><div className="num mt-2 text-sm font-medium">{i.metric}</div></div>
            </li>))}
        </ol>
      </Panel>

      <Panel kicker="What is really being tested" title="Five qualities" id="pillars">
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {r.pillars.map((p) => (
            <li key={p.name} className="rounded-xl border border-line bg-panel2/50 p-4">
              <h3 className="font-semibold">{p.name}</h3><p className="text-xs text-mute">{p.question}</p>
              <div className="mt-2"><VerdictChip v={p.verdict} /></div>
              <div className="num mt-2 text-sm font-medium">{p.metric}</div><p className="mt-1 text-xs leading-relaxed text-mute">{p.evidence}</p>
            </li>))}
        </ul>
      </Panel>

      <Panel kicker="Submission" title="Deliverables" id="deliverables">
        <ul className="space-y-2">
          {r.deliverables.map((d) => (
            <li key={d.label} className="flex items-start gap-3 rounded-xl border border-line bg-panel2/50 p-3.5">
              <span aria-hidden className={`mt-0.5 grid h-5 w-5 place-items-center rounded-full text-xs font-bold ${d.ok ? 'bg-up/20 text-up' : 'bg-warn/20 text-warn'}`}>{d.ok ? '✓' : '…'}</span>
              <div><div className="text-sm font-semibold">{d.label}</div><div className="text-xs text-mute">{d.note}</div></div>
            </li>))}
        </ul>
      </Panel>
    </div>
  );
}
