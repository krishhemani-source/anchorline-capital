'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const items = [
  { href: '/', label: 'Mission control', match: (p: string) => p === '/' },
  { href: '/karthik', label: 'Karthik', match: (p: string) => p.startsWith('/karthik') },
  { href: '/family/1', label: 'Family', match: (p: string) => p.startsWith('/family') },
  { href: '/owner', label: 'Mr Anand', match: (p: string) => p.startsWith('/owner') },
  { href: '/rubric', label: 'Rubric', match: (p: string) => p.startsWith('/rubric') },
];
export function NavLinks() {
  const p = usePathname() ?? '/';
  return (
    <nav aria-label="Main" className="-mx-1 overflow-x-auto">
      <ul className="flex min-w-max gap-1">
        {items.map((i) => {
          const on = i.match(p);
          return <li key={i.href}><Link href={i.href} aria-current={on ? 'page' : undefined} className={`block rounded-lg px-3 py-2 text-sm font-medium transition ${on ? 'bg-white/10 text-ink' : 'text-mute hover:bg-white/5 hover:text-ink'}`}>{i.label}</Link></li>;
        })}
      </ul>
    </nav>
  );
}
