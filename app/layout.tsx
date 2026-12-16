import './globals.css';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { NavLinks } from '@/components/nav';
import { ThemeToggle } from '@/components/theme-toggle';
import { Pill, ago } from '@/components/ui';
import { latest } from '@/lib/dashboard/data';

export const metadata = { title: 'Anchorline Capital — News-Driven Pilot', description: 'Autonomous, news-driven paper-trading pilot. Paper trading only; learning exercise, not investment advice.' };
export const dynamic = 'force-dynamic';

export default async function RootLayout({ children }: { children: ReactNode }) {
  const s = await latest().catch(() => null);
  const mins = s?.heartbeat ? (Date.now() - new Date(s.heartbeat).getTime()) / 60000 : null;
  const healthy = mins != null && mins < 30;
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: "try{var t=localStorage.getItem('theme');if(t=='light'||t=='dark')document.documentElement.dataset.theme=t}catch(e){}" }} /></head>
      <body className="min-h-screen font-sans antialiased">
        <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-panel focus:px-3 focus:py-2">Skip to content</a>
        <header className="sticky top-0 z-40 border-b border-line bg-bg/80 backdrop-blur-md">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
            <Link href="/" className="flex items-center gap-2.5" aria-label="Anchorline Capital home">
              <span aria-hidden className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-brand to-cyan-400 text-on-brand">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="5" r="2.2" /><path d="M12 7.2V21M5 13a7 7 0 0 0 14 0M8 11h8" /></svg>
              </span>
              <span className="leading-tight"><span className="block text-sm font-semibold tracking-tight">Anchorline Capital</span><span className="block text-[11px] text-mute">News-driven pilot</span></span>
            </Link>
            <div className="order-3 w-full sm:order-none sm:w-auto sm:flex-1"><NavLinks /></div>
            <div className="ml-auto flex items-center gap-2">
              <ThemeToggle />
              {s ? <>
                <Pill kind={s.dryRun ? 'amber' : 'green'} dot={!s.dryRun}>{s.dryRun ? 'Dry run' : 'Live · paper'}</Pill>
                <Pill kind={healthy ? 'green' : 'amber'}>{healthy ? '● System healthy' : '○ Waiting for a run'} · {ago(s.heartbeat)}</Pill>
              </> : <Pill kind="gray">Connecting…</Pill>}
            </div>
          </div>
        </header>
        <main id="content" className="mx-auto max-w-7xl px-4 py-7 sm:px-6">{children}</main>
        <footer className="mx-auto max-w-7xl border-t border-line px-4 py-6 text-xs text-mute sm:px-6">
          <p>Paper trading only — an Alpaca paper account, no real money. A learning exercise, not investment advice. Every figure on this site is read from the system&apos;s own decision log and reconciled to Alpaca.</p>
          <p className="mt-1">Source: <a className="text-info underline underline-offset-2" href="https://github.com/krishhemani-source/anchorline-capital" target="_blank" rel="noopener noreferrer">github.com/krishhemani-source/anchorline-capital</a></p>
        </footer>
      </body>
    </html>
  );
}
