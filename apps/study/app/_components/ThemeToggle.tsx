'use client';

import { useEffect, useState } from 'react';

const KEY = 'skimlint-study:chrome';

/** Dark by default, like an editor; light only when the visitor asks for it. Code colours follow the code theme. */
export function ThemeToggle() {
  const [light, setLight] = useState(false);

  useEffect(() => {
    setLight(document.documentElement.dataset.theme === 'light');
  }, []);

  function toggle() {
    const next = !light;
    setLight(next);
    if (next) document.documentElement.dataset.theme = 'light';
    else delete document.documentElement.dataset.theme;
    try {
      if (next) localStorage.setItem(KEY, 'light');
      else localStorage.removeItem(KEY);
    } catch {
      // The choice still applies to this page view.
    }
  }

  return (
    <button className="theme-toggle" onClick={toggle} title={light ? 'Switch to dark' : 'Switch to light'} aria-label="Toggle light and dark">
      {light ? '◐ light' : '◑ dark'}
    </button>
  );
}
