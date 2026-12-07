import type { Metadata, Viewport } from 'next';
import { Geist_Mono, JetBrains_Mono } from 'next/font/google';
import type { ReactNode } from 'react';
import { mode } from '../lib/config';
import { Mark } from './_components/Mark';
import { Nav } from './_components/Nav';
import { ThemeToggle } from './_components/ThemeToggle';
import './globals.css';

// Downloaded at build time and served by the app itself: no request goes to Google at runtime.
const ui = Geist_Mono({ subsets: ['latin'], variable: '--font-ui', display: 'swap' });
const code = JetBrains_Mono({ subsets: ['latin'], variable: '--font-code', display: 'swap' });

export const metadata: Metadata = {
  title: 'skimlint study: which code would you rather read?',
  description:
    'An open study on code readability. Pick which of two real functions you would rather read; your choices train an open model.',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0b0c0e' };

// The site is dark unless the visitor chose light; applied before the first paint so it never flashes.
const THEME_SCRIPT = `try{if(localStorage.getItem('skimlint-study:chrome')==='light')document.documentElement.dataset.theme='light'}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${ui.variable} ${code.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <header className="titlebar">
          <a className="brand" href="/">
            <Mark size={18} />
            <span>skimlint</span>
            <span className="crumb">/ study</span>
          </a>
          {mode() === 'local' && <span className="badge">local</span>}
          <span className="spacer" />
          <Nav />
          <ThemeToggle />
        </header>
        {children}
      </body>
    </html>
  );
}
