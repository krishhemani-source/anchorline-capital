// Email trust tiers. Only OFFICIAL can change rules. Everything else is logged and ignored.
export interface AuthInput { fromAddr: string; authResults: string[]; official?: string; mode?: string }
export interface Tier { tier: 'official' | 'other'; reason: string; auth: string }

const domainOf = (a: string) => a.toLowerCase().split('@')[1] ?? '';
const endsWithDomain = (host: string, dom: string) => !!dom && (host === dom || host.endsWith('.' + dom));

export function classifyEmail(i: AuthInput): Tier {
  const official = (i.official ?? process.env.OFFICIAL_SENDER ?? '').trim().toLowerCase();
  const from = i.fromAddr.trim().toLowerCase();
  const dom = domainOf(official);
  // The TOPMOST Authentication-Results added by Gmail is the only one we believe (senders can forge lower ones).
  const line = i.authResults.find((l) => /^\s*mx\.google\.com/i.test(l)) ?? '';
  const get = (re: RegExp) => line.match(re)?.[1]?.toLowerCase() ?? '';
  const dmarc = get(/dmarc=(\w+)/i), dkim = get(/dkim=(\w+)/i), spf = get(/spf=(\w+)/i);
  const dkimDom = (line.match(/dkim=pass[^;]*?header\.(?:i|d)=@?([\w.-]+)/i)?.[1] ?? '').toLowerCase();
  const fromDom = (line.match(/dmarc=pass[^;]*?header\.from=([\w.-]+)/i)?.[1] ?? '').toLowerCase();
  const spfDom = (line.match(/spf=pass[^;]*?smtp\.mailfrom=[^;\s)]*?@?([\w.-]+)[\s;)]/i)?.[1] ?? '').toLowerCase();
  const auth = line ? `dmarc=${dmarc || '-'} dkim=${dkim || '-'} spf=${spf || '-'}` : 'no Gmail authentication result';

  if (!official) return { tier: 'other', reason: 'OFFICIAL_SENDER is not configured', auth };
  if (from !== official) return { tier: 'other', reason: `sender ${from || 'unknown'} is not the official sender`, auth };
  if ((i.mode ?? process.env.EMAIL_AUTH_MODE ?? 'strict') === 'from_only') return { tier: 'official', reason: 'official sender (auth check relaxed by config)', auth };
  const dmarcOk = dmarc === 'pass' && endsWithDomain(fromDom, dom);
  // DMARC itself passes when EITHER SPF or DKIM passes in alignment with the From domain, so accept either one. A spoofer cannot
  // pass SPF/DKIM aligned to the official domain, and a Workspace domain without a DMARC record still gets recognised.
  const dkimOk = dkim === 'pass' && endsWithDomain(dkimDom, dom);
  const spfOk = spf === 'pass' && !!spfDom && endsWithDomain(spfDom, dom);
  const dkimSpfOk = dkimOk || spfOk;
  if (dmarcOk || dkimSpfOk) return { tier: 'official', reason: 'official sender, authentication passed', auth };
  return { tier: 'other', reason: `claims to be the official sender but authentication did not pass (${auth}) - treated as spoofed`, auth };
}
