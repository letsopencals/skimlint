import { Cls } from '../grid/classes.js';
import type { GridLine } from '../grid/grid.js';

export interface ThumbOptions {
  cellW: number;
  cellH: number;
  maxCols: number;
  maxRows: number;
  /** Bar height as a share of the line height (1 = solid rows; ~0.55 looks like text). */
  barRatio?: number;
}

export const DEFAULT_THUMB: ThumbOptions = { cellW: 2, cellH: 4, maxCols: 140, maxRows: 240 };

/** Same footprint as 12px monospace code at line-height 1.5: the squint view of the rating page. */
export const TEXT_THUMB: ThumbOptions = { cellW: 7.22, cellH: 18, maxCols: 200, maxRows: 400, barRatio: 0.5 };

const round2 = (value: number) => Math.round(value * 100) / 100;

interface Bar {
  height: number;
  offset: number;
}

/** Bar height and its offset from the top of the line: solid rows unless a bar ratio is set. */
function barShape(opt: ThumbOptions): Bar {
  if (!opt.barRatio) return { height: opt.cellH - 1, offset: 0 };

  const height = opt.cellH * opt.barRatio;
  return { height, offset: (opt.cellH - height) / 2 };
}

/** End of the run of one glyph class that starts at `start`; a space always ends a run. */
function runEnd(line: GridLine, start: number, limit: number): number {
  let end = start + 1;
  while (end < limit && line.cls[end] === line.cls[start] && line.text[end] !== ' ') end++;
  return end;
}

/** Adds one bar path per glyph-class run of a row to `paths`; returns the column where the ink ends. */
function rowBars(line: GridLine, row: number, opt: ThumbOptions, bar: Bar, paths: string[][]): number {
  const limit = Math.min(line.text.length, opt.maxCols);
  let inkEnd = 0;
  let start = 0;
  while (start < limit) {
    const cls = line.cls[start];
    if (cls === Cls.Space || line.text[start] === ' ') {
      start++;
      continue;
    }

    const end = runEnd(line, start, limit);
    const width = round2((end - start) * opt.cellW);
    const left = round2(start * opt.cellW);
    const top = round2(row * opt.cellH + bar.offset);
    paths[cls].push(`M${left} ${top}h${width}v${round2(bar.height)}h-${width}z`);

    inkEnd = end;
    start = end;
  }
  return inkEnd;
}

/** One `<path>` holding every bar of a glyph class (CSS class `c<cls>`), or nothing if it has none. */
function classPathElement(classPaths: string[], cls: number): string {
  if (!classPaths.length) return '';

  return `<path class="c${cls}" d="${classPaths.join('')}"/>`;
}

/**
 * The unit's shape with the letters gone: one bar per run of a glyph class. Classes map to CSS
 * classes `c1`…`c6`, so the page's theme colours them.
 */
export function thumbnail(lines: GridLine[], opt: ThumbOptions = DEFAULT_THUMB): string {
  const rows = lines.slice(0, opt.maxRows);
  const bar = barShape(opt);
  const paths: string[][] = [[], [], [], [], [], [], []];

  let widest = 0;
  rows.forEach((line, row) => {
    widest = Math.max(widest, rowBars(line, row, opt, bar, paths));
  });

  const width = Math.ceil(Math.max(40, widest) * opt.cellW);
  const height = Math.ceil(Math.max(1, rows.length) * opt.cellH);
  const body = paths.map(classPathElement).join('');
  const truncated = lines.length > rows.length;
  const title = truncated ? `<title>first ${rows.length} of ${lines.length} lines</title>` : '';

  const size = `viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"`;
  return `<svg class="thumb" ${size} xmlns="http://www.w3.org/2000/svg">${title}${body}</svg>`;
}
