// Verifies Gmail SMTP login and IMAP login. Sends nothing, reads nothing but the mailbox count.
import { gmailCreds } from '../lib/email/sender';
const { user, pass } = gmailCreds();
const nodemailer = await import('nodemailer');
const tx = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass } });
await tx.verify().then(() => console.log('SMTP login OK'), (e) => console.log('SMTP FAILED:', String(e.message).slice(0, 150)));
const { ImapFlow } = await import('imapflow');
const c = new ImapFlow({ host: 'imap.gmail.com', port: 993, secure: true, auth: { user, pass }, logger: false });
try { await c.connect(); const l = await c.getMailboxLock('INBOX', { readOnly: true }); console.log('IMAP login OK, INBOX messages:', (c.mailbox as any).exists); l.release(); await c.logout(); }
catch (e: any) { console.log('IMAP FAILED:', String(e.message).slice(0, 150)); }
process.exit(0);
