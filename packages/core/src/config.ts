import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** What fits on the reader's screen at once, in character cells. Personal: set it in skimlint.config.json. */
export interface Viewport {
  cols: number;
  rows: number;
}

export const DEFAULT_VIEWPORT: Viewport = { cols: 120, rows: 50 };

export interface Config {
  viewport: Viewport;
}

/** Reads `skimlint.config.json` from `dir` if present: `{ "viewport": { "cols": 110, "rows": 45 } }`. */
export function loadConfig(dir = process.cwd()): Config {
  const file = join(dir, 'skimlint.config.json');
  const raw = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Partial<Config>) : {};
  return { viewport: { ...DEFAULT_VIEWPORT, ...raw.viewport } };
}

/** `110x45` → { cols: 110, rows: 45 }. */
export function parseViewport(s: string): Viewport {
  const m = /^(\d+)x(\d+)$/i.exec(s.trim());
  if (!m) throw new Error(`viewport must look like 110x45, got "${s}"`);
  return { cols: Number(m[1]), rows: Number(m[2]) };
}
