// One address sends AND reads (the evaluator hard-codes it). Gmail SMTP with an app password.
export interface Outgoing { to: string; subject: string; text: string; html?: string; inReplyTo?: string; references?: string[] }

export function gmailCreds() {
  const user = (process.env.AGENT_EMAIL ?? '').trim(), pass = (process.env.GMAIL_APP_PASSWORD ?? '').replace(/\s+/g, '');
  if (!user || !pass) throw new Error('AGENT_EMAIL and GMAIL_APP_PASSWORD must both be set');
  return { user, pass };
}

export type Sender = (m: Outgoing) => Promise<void>;

export const sendEmail: Sender = async (m) => {
  if ((process.env.EMAIL_PROVIDER ?? 'gmail') === 'log') { console.log('[email:log]', m.to, m.subject); return; }
  const { user, pass } = gmailCreds();
  const nodemailer = await import('nodemailer');
  const tx = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass } });
  await tx.sendMail({ from: `Anchorline Pilot <${user}>`, to: m.to, subject: m.subject, text: m.text, html: m.html, inReplyTo: m.inReplyTo, references: m.references });
};
