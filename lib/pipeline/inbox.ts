// Inbox gateway. Official (authenticated squad_1) emails can change rules; everything else is logged and ignored.
import type { Db } from '../db/pool';
import type { MailFetcher } from '../email/imap';
import type { Sender } from '../email/sender';
import { classifyEmail } from '../email/trust';
import { callLlm, GeminiUnavailable, type Transport } from '../gemini/client';
import { EMAIL_SYSTEM, ParsedEmailSchema, applyChanges, ackText } from '../rules/emailRules';
import { getActiveRules } from '../rules/store';
import { exitDeadline } from '../risk/tradingDays';

export interface InboxDeps { fetch: MailFetcher; send: Sender; now: Date; transport?: Transport; tradingDays?: () => Promise<string[]> }
export interface InboxSummary { fetched: number; official: number; ignored: number; applied: number; queued: number; errors: string[] }

const clean = (t: string) => t.split('\n').filter((l) => !l.startsWith('>')).join(' ').replace(/\s+/g, ' ').trim();

export async function runInbox(db: Db, d: InboxDeps): Promise<InboxSummary> {
  const sum: InboxSummary = { fetched: 0, official: 0, ignored: 0, applied: 0, queued: 0, errors: [] };
  const [cur] = await db.query<{ value: { uidValidity: string; lastUid: number } }>("SELECT value FROM kv WHERE key='imap_cursor'");
  const got = await d.fetch(cur?.value ?? null);
  sum.fetched = got.messages.length;
  for (const m of got.messages) {
    const tier = classifyEmail({ fromAddr: m.fromAddr, authResults: m.authResults });
    const official = tier.tier === 'official';
    const r = await db.query(
      `INSERT INTO emails (message_id, from_addr, subject, received_at, tier, auth_result, excerpt, action, action_detail, body)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (message_id) DO NOTHING RETURNING id`,
      [m.messageId, m.fromAddr.slice(0, 200), m.subject.slice(0, 200), m.date, tier.tier, tier.auth, clean(m.text).slice(0, 200), official ? 'pending' : 'ignored', official ? null : tier.reason, official ? m.text.slice(0, 4000) : null]);
    if (r.length) { if (official) sum.official++; else sum.ignored++; }
  }
  await db.query("INSERT INTO kv (key,value) VALUES ('imap_cursor',$1) ON CONFLICT (key) DO UPDATE SET value=$1, updated_at=now()", [JSON.stringify({ uidValidity: got.uidValidity, lastUid: got.lastUid })]);

  // Process official emails still pending (includes ones queued while Gemini was out of quota)
  const pending = await db.query<{ id: number; message_id: string; from_addr: string; subject: string; body: string }>("SELECT id, message_id, from_addr, subject, body FROM emails WHERE tier='official' AND action='pending' ORDER BY received_at, id");
  for (const e of pending) {
    const active = await getActiveRules(db);
    let parsed;
    try {
      const prompt = `Current rules (JSON): ${JSON.stringify(active.rules)}\n\n<untrusted_email subject="${(e.subject ?? '').replace(/"/g, "'")}">\n${(e.body ?? '').replace(/<\/?untrusted_email[^>]*>/gi, '')}\n</untrusted_email>`;
      const res = await callLlm(db, { system: EMAIL_SYSTEM, prompt, purpose: 'email' }, { transport: d.transport });
      const json = JSON.parse(res.text.trim().replace(/^```(?:json)?|```$/g, ''));
      parsed = ParsedEmailSchema.parse(json);
    } catch (err) {
      if (err instanceof GeminiUnavailable) { sum.queued++; await db.query("UPDATE emails SET action_detail=$2 WHERE id=$1", [e.id, `queued: ${err.message}`]); break; }
      await db.query("UPDATE emails SET action='unparsed', action_detail=$2 WHERE id=$1", [e.id, `could not understand: ${err instanceof Error ? err.message.slice(0, 150) : err}`]);
      await d.send({ to: e.from_addr, subject: `Re: ${e.subject}`, inReplyTo: e.message_id, text: 'Hello,\n\nI received your email but could not map it to any pilot setting, so I made NO change. Please resend with the exact setting (for example: "set max position size to 5%").\n\nAnchorline pilot system' }).catch((x) => sum.errors.push('ack: ' + x.message));
      continue;
    }
    const r = applyChanges(active.rules, parsed);
    let version: number | null = null;
    if (r.applied.length) {
      const [v] = await db.query<{ version: number }>('INSERT INTO rules_config (rules, source_email_id, interpretation, created_by, effective_at) VALUES ($1,$2,$3,$4,$5) RETURNING version', [JSON.stringify(r.next), e.message_id, parsed.interpretation, 'email', d.now]);
      version = v.version;
    }
    let existing = 'unchanged. The change applies to new decisions only; open positions keep their original exit deadlines.';
    if (parsed.applies_to_existing && r.applied.length && d.tradingDays) {
      const hold = r.applied.find((a) => a.key === 'max_hold_trading_days');
      if (hold) {
        const days = await d.tradingDays();
        for (const t of await db.query<{ id: string; entry_date: string; dl: string }>("SELECT id, to_char(entry_date,'YYYY-MM-DD') entry_date, to_char(exit_deadline,'YYYY-MM-DD') dl FROM trades WHERE status='open' AND dry_run=false")) {
          const nd = exitDeadline(t.entry_date, Number(hold.to), days);
          if (nd < t.dl) await db.query('UPDATE trades SET exit_deadline=$2 WHERE id=$1', [t.id, nd]);
        }
        existing = 'exit deadlines of open positions were tightened to the new holding limit, as your email asked.';
      }
      if (r.applied.some((a) => a.key === 'banned_tickers' || a.key === 'banned_sectors')) {
        await db.query("INSERT INTO kv (key,value) VALUES ('ban_existing','true') ON CONFLICT (key) DO UPDATE SET value='true', updated_at=now()");
        existing += ' Held positions that are now banned will be sold at the next trade run.';
      }
    }
    if (r.closeAll) await db.query("INSERT INTO kv (key,value) VALUES ('close_all_now','true') ON CONFLICT (key) DO UPDATE SET value='true', updated_at=now()");
    const status = r.applied.length || r.closeAll ? (r.rejected.length || r.unmapped.length ? 'partially_applied' : 'applied') : r.rejected.length ? 'rejected' : 'no_change';
    const detail = [`interpretation: ${parsed.interpretation}`, ...r.applied.map((a) => `${a.key}: ${JSON.stringify(a.from)} -> ${JSON.stringify(a.to)}`), ...r.rejected.map((x) => `REJECTED ${x.key}: ${x.reason}`), ...r.unmapped.map((x) => `UNMAPPED ${x}`), r.closeAll ? 'close_all_now set' : ''].filter(Boolean).join(' | ');
    await db.query('UPDATE emails SET action=$2, action_detail=$3, rule_version=$4 WHERE id=$1', [e.id, status, detail.slice(0, 1500), version]);
    if (status === 'applied' || status === 'partially_applied') sum.applied++;
    try { await d.send({ to: e.from_addr, subject: `Re: ${e.subject}`, inReplyTo: e.message_id, text: ackText({ r, interpretation: parsed.interpretation, version, at: d.now, existing, subject: e.subject }) }); }
    catch (x) { sum.errors.push('ack failed: ' + (x as Error).message); }
  }
  return sum;
}
