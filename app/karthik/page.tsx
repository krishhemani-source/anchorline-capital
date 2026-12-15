import Link from 'next/link';
import { latest, curve, trades, rejected, trust, ruleHistory, emails, costs, runs, geminiToday, dryRunCount, START_EQUITY } from '@/lib/dashboard/data';
import { Badge, Card, Curve, Ext, Stat, Table, ago, pct, tone, usd, when } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function Karthik() {
  const [s, pts, tr, rej, tru, rh, em, co, ru, gu, dry] = await Promise.all([latest(), curve(), trades(), rejected(), trust(), ruleHistory(), emails(), costs(), runs(), geminiToday(), dryRunCount()]);
  const open = tr.filter((t: any) => ['open', 'closing', 'submitted'].includes(t.status));
  const ret = s.equity / START_EQUITY - 1;
  const kind = (a: string) => (a === 'applied' ? 'green' : a === 'ignored' || a === 'rejected' ? 'red' : 'amber') as 'green' | 'red' | 'amber';
  return (
    <div className="space-y-6">
      <Link href="/" className="text-sm text-blue-700">← Back</Link>
      <div className="flex flex-wrap items-center gap-2"><h1 className="text-2xl font-bold">Investment head — full picture</h1>
        {s.dryRun && <Badge kind="amber">DRY RUN: no orders placed</Badge>}{s.rules.kill_switch && <Badge kind="red">KILL SWITCH ON</Badge>}<Badge kind="blue">Rule version {s.version}</Badge></div>
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Equity" value={usd(s.equity)} sub={<span className={tone(ret)}>{pct(ret)} vs $100,000 start</span>} />
        <Stat label="Cash" value={usd(s.cash)} sub={`${((s.cash / s.equity) * 100).toFixed(1)}% of equity (buffer ≥ ${(s.rules.min_cash_buffer_pct * 100).toFixed(0)}%)`} />
        <Stat label="Completed trades" value={`${s.done} / 20`} sub={`${s.open} open · ${s.wins} winners`} />
        <Stat label="Last system run" value={ago(s.heartbeat)} sub={`data as of ${when(s.asOf)}`} />
      </div>
      <Card title="Equity curve vs start and SPY"><Curve pts={pts} /></Card>

      <Card title="Open positions (each must be sold within 3 trading days)">
        <Table head={['Stock', 'Qty', 'Entry', 'Stop / target', 'Sell by', 'Status']} empty="No open positions."
          rows={open.map((t: any) => [<b key="a">{t.ticker}</b>, t.qty, t.entry_price ? usd(t.entry_price) : 'working', `${usd(t.stop_price)} / ${usd(t.target_price)}`, t.exit_deadline ? String(t.exit_deadline).slice(0, 10) : '—', <Badge key="s">{t.status}</Badge>])} />
      </Card>

      <Card title={`Trade ledger — every trade, its reason and source${dry ? ` (${dry} rehearsal trades not shown)` : ''}`}>
        <Table head={['Stock / size', 'Why (checkable)', 'Source', 'Rule v', 'Entry → exit', 'Result']} empty="No trades yet."
          rows={tr.map((t: any) => [
            <div key="a"><b>{t.ticker}</b> ×{t.qty}<div className="text-xs text-slate-500">{t.event_type}</div></div>,
            <div key="b" className="max-w-md text-slate-700">{t.reason}</div>,
            <div key="c"><Ext href={t.source_url}>open news</Ext><div className="text-xs text-slate-500">{t.source_id}</div></div>,
            t.rule_version,
            <div key="d" className="text-xs">{t.entry_price ? `${usd(t.entry_price)} · ${when(t.entry_at)}` : 'pending'}<br />{t.exit_price ? `${usd(t.exit_price)} · ${when(t.exit_at)} (${t.exit_reason})` : t.status}</div>,
            t.pnl != null ? <div key="e" className={tone(t.pnl)}>{usd(t.pnl)}<div className="text-xs">{pct(t.return_pct)} vs SPY {pct(t.spy_return_pct)}</div></div> : <Badge key="f">{t.status}</Badge>])} />
      </Card>

      <Card title="Rejected and waiting candidates — every decision with the rule that made it">
        <Table head={['When', 'Stock', 'News', 'Decision and reason']} empty="No candidates yet."
          rows={rej.map((c: any) => [when(c.created_at), <b key="a">{c.ticker}</b>, <Ext key="b" href={c.source_url}>{String(c.headline).slice(0, 90)}</Ext>, <div key="c"><Badge kind={c.decision === 'pending' ? 'amber' : 'gray'}>{c.decision}</Badge> <span className="text-slate-700">{(c.reasons ?? []).join('; ')}</span></div>])} />
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Source trust (learned from results; beat SPY = win)">
          <Table head={['Source', 'Type', 'Trust', 'Wins / losses']} rows={tru.now.map((t: any) => [t.source_id, t.event_type === '*' ? 'all' : t.event_type, <b key="a">{(t.alpha / (t.alpha + t.beta)).toFixed(2)}</b>, `${Number(t.alpha).toFixed(0)} / ${Number(t.beta).toFixed(0)} (incl. prior)`])} />
          <h3 className="mb-1 mt-4 text-xs font-semibold uppercase text-slate-500">Trust changes over time</h3>
          <Table head={['When', 'Source', 'Outcome', 'Trust after', 'Why']} empty="No trades have closed yet, so no trust has changed." rows={tru.history.map((h: any) => [when(h.at), h.source_id, <Badge key="a" kind={h.outcome === 'win' ? 'green' : h.outcome === 'loss' ? 'red' : 'gray'}>{h.outcome}</Badge>, Number(h.trust).toFixed(3), <span key="b" className="text-xs">{h.note}</span>])} />
        </Card>
        <Card title="Rule-change history (every trade records its rule version)">
          <Table head={['Version', 'Effective', 'From', 'Interpretation']} rows={rh.map((r: any) => [<b key="a">v{r.version}</b>, when(r.effective_at), r.created_by === 'email' ? 'Official email' : 'System', <span key="b" className="text-xs">{r.interpretation}<br />cap {(r.rules.max_position_pct * 100).toFixed(1)}% · hold {r.rules.max_hold_trading_days}d · buffer {(r.rules.min_cash_buffer_pct * 100).toFixed(0)}% · kill {String(r.rules.kill_switch)}{r.rules.banned_tickers?.length ? ` · banned ${r.rules.banned_tickers.join(',')}` : ''}{r.rules.banned_sectors?.length ? ` · banned sectors ${r.rules.banned_sectors.join(',')}` : ''}</span>])} />
        </Card>
      </div>

      <Card title="Emails received (only the authenticated official sender can change rules)">
        <Table head={['Received', 'From', 'Subject', 'Tier / auth', 'Action']} empty="No emails yet."
          rows={em.map((e: any) => [when(e.received_at), e.from_addr, String(e.subject ?? '').slice(0, 70), <div key="a"><Badge kind={e.tier === 'official' ? 'blue' : 'gray'}>{e.tier}</Badge><div className="text-xs text-slate-500">{e.auth_result}</div></div>, <div key="b"><Badge kind={kind(e.action)}>{e.action}</Badge>{e.rule_version ? ` → v${e.rule_version}` : ''}<div className="max-w-sm text-xs text-slate-600">{String(e.action_detail ?? '').slice(0, 260)}</div></div>])} />
      </Card>

      <Card title="Cost of running the system, per day">
        <Table head={['Day (Pacific)', 'Gemini calls', 'Tokens in / out', 'Actual cost', 'Equivalent at paid rates*', 'Hosting']} empty="No usage recorded yet."
          rows={co.map((c: any) => [String(c.day).slice(0, 10), c.gemini_calls, `${c.input_tokens} / ${c.output_tokens}`, usd(c.actual_usd, 2), usd(c.equivalent_usd, 4), usd(c.hosting_usd, 2)])} />
        <p className="mt-2 text-xs text-slate-500">*Free Gemini tier means the real cost is $0. The equivalent column prices the same tokens at paid rates (config assumption: ${process.env.GEMINI_PAID_IN_PER_M ?? '0.30'} in / ${process.env.GEMINI_PAID_OUT_PER_M ?? '2.50'} out per million tokens). Vercel, Neon, cron-job.org and Gmail are on free plans ($0).</p>
        <Table head={['Day', 'Purpose', 'Calls', 'Failed']} rows={gu.map((g: any) => [String(g.pt_day).slice(0, 10), g.purpose, g.calls, g.failed])} />
      </Card>

      <Card title="System run log (heartbeat)">
        <Table head={['Started', 'Job', 'Status', 'Detail']} rows={ru.map((r: any) => [when(r.started_at), r.job, <Badge key="a" kind={r.status === 'ok' ? 'green' : r.status === 'error' ? 'red' : 'amber'}>{r.status}</Badge>, <span key="b" className="break-all text-xs">{String(r.error ?? r.detail ?? '').slice(0, 220)}</span>])} />
      </Card>
    </div>
  );
}
