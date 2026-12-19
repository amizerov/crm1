'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import ThemeToggle from './ThemeToggle';

export default function SiteShell({ children, header, footer }: {
  children: ReactNode;
  header: ReactNode;
  footer: ReactNode;
}) {
  const pathname = usePathname();
  if (pathname === '/') return children;

  return <>
    {header}
    <ThemeToggle />
    <main className="flex-1 w-[80%] mx-auto px-4 py-5 min-h-0 has-[>[data-dashboard]]:grid has-[>[data-dashboard]]:min-h-min">
      {children}
    </main>
    {footer}
  </>;
}
