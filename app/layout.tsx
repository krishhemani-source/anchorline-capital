import './globals.css';
import type { ReactNode } from 'react';

export const metadata = { title: 'Anchorline Capital — News-Driven Pilot', description: 'Paper-trading pilot dashboard. Learning exercise, not investment advice.' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">{children}</main>
        <footer className="mx-auto max-w-6xl px-4 pb-8 text-xs text-slate-500 sm:px-6">Paper trading only (Alpaca paper account, no real money). Learning exercise, not investment advice.</footer>
      </body>
    </html>
  );
}
