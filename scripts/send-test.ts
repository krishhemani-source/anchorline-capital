import { sendEmail } from '../lib/email/sender';
const to = process.env.ALERT_EMAIL!;
await sendEmail({ to, subject: 'Anchorline pilot - email test', text: 'This is a test message from the Anchorline pilot mailbox. If you can read it, sending works. No action needed.' });
console.log('sent test email to ALERT_EMAIL (' + to.replace(/^(.).*(@.*)$/, '$1***$2') + ')');
process.exit(0);
