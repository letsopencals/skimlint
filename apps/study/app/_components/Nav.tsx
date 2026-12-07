'use client';

import { usePathname } from 'next/navigation';

const LINKS = [
  { href: '/', label: 'vote' },
  { href: '/research', label: 'research' },
  { href: '/me', label: 'profile' },
  { href: '/profile', label: 'about you' },
];

/** Title bar links; the current page is marked. */
export function Nav() {
  const path = usePathname();
  return (
    <nav className="nav">
      {LINKS.map((link) => (
        <a key={link.href} href={link.href} aria-current={path === link.href ? 'page' : undefined}>
          {link.label}
        </a>
      ))}
    </nav>
  );
}
