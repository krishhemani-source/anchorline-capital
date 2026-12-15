// Gmail IMAP reader. BODY.PEEK semantics (imapflow fetches source without setting \Seen). Progress tracked by UID in the DB.
export interface InMsg { uid: number; messageId: string; fromAddr: string; subject: string; date: Date; text: string; authResults: string[]; inReplyTo?: string; references?: string[] }
export interface FetchResult { messages: InMsg[]; lastUid: number; uidValidity: string }
export type MailFetcher = (cursor: { uidValidity: string; lastUid: number } | null) => Promise<FetchResult>;

export const fetchGmail: MailFetcher = async (cursor) => {
  const { gmailCreds } = await import('./sender');
  const { user, pass } = gmailCreds();
  const { ImapFlow } = await import('imapflow');
  const { simpleParser } = await import('mailparser');
  const client = new ImapFlow({ host: 'imap.gmail.com', port: 993, secure: true, auth: { user, pass }, logger: false, socketTimeout: 30_000 });
  await client.connect();
  try {
    const lock = await client.getMailboxLock('INBOX', { readOnly: true });
    try {
      const uidValidity = String(client.mailbox && (client.mailbox as { uidValidity?: bigint }).uidValidity);
      const fresh = !cursor || cursor.uidValidity !== uidValidity;
      const found = fresh ? await client.search({ since: new Date(Date.now() - 4 * 86400_000) }, { uid: true }) : await client.search({ uid: `${cursor!.lastUid + 1}:*` }, { uid: true });
      const uids = (found || []).map(Number).filter((u) => fresh || u > cursor!.lastUid).sort((a, b) => a - b).slice(0, 25);
      const messages: InMsg[] = [];
      for (const uid of uids) {
        const m = await client.fetchOne(String(uid), { source: true, internalDate: true }, { uid: true });
        if (!m || !m.source) continue;
        const p = await simpleParser(m.source);
        const auth = p.headerLines.filter((h) => h.key === 'authentication-results').map((h) => h.line.replace(/^authentication-results:\s*/i, '').replace(/\r?\n\s+/g, ' '));
        const from = p.from?.value?.[0]?.address ?? '';
        if (from.toLowerCase() === user.toLowerCase()) continue; // our own mail
        messages.push({ uid, messageId: p.messageId ?? `uid-${uidValidity}-${uid}`, fromAddr: from, subject: p.subject ?? '', date: p.date ?? new Date(m.internalDate as Date), text: p.text ?? '', authResults: auth,
          inReplyTo: p.inReplyTo, references: Array.isArray(p.references) ? p.references : p.references ? [p.references] : [] });
      }
      return { messages, lastUid: uids.length ? uids[uids.length - 1] : (cursor && !fresh ? cursor.lastUid : Math.max(0, Number((client.mailbox as { uidNext?: number }).uidNext ?? 1) - 1)), uidValidity };
    } finally { lock.release(); }
  } finally { await client.logout().catch(() => {}); }
};
