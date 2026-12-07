import { Cls } from '../grid/classes.js';
import { type GridLine, isStructural } from '../grid/grid.js';
import type { FeatureContext, FeatureValues } from './context.js';

/**
 * A line's shape with the names gone: words → `w`, digits → `d`, strings → `q`, symbols and brackets kept
 * literally, spaces and trailing comments dropped. `$row['email'] = $item->email;` → `w[q]=w->w;`.
 */
export function signature(l: GridLine): string {
  let out = '';
  let k = l.indent;
  while (k < l.text.length) {
    const c = l.cls[k];
    if (c === Cls.Comment) break;
    if (c === Cls.Space || l.text[k] === ' ') {
      k++;
      continue;
    }
    let e = k + 1;
    while (e < l.text.length && l.cls[e] === c && l.text[e] !== ' ') e++;
    out += c === Cls.Word ? 'w' : c === Cls.Digit ? 'd' : c === Cls.String ? 'q' : l.text.slice(k, e);
    k = e;
  }
  return out;
}

/** The line's beginning: its first run literally (`$row`, `const`, `<`) plus the shape of what follows. */
export function prefixKey(l: GridLine): string {
  const t = l.text.slice(l.indent);
  const first = /^[\p{L}\d_$]+|^\S/u.exec(t)?.[0] ?? '';
  return `${l.indent}|${first}|${signature(l).slice(first.length > 0 && /[\p{L}\d_$]/u.test(first[0]) ? 1 : first.length, 6)}`;
}

/**
 * Repetition: code that repeats a line shape (column assignments, constants, plain JSX, case lists) is read
 * as one pattern instead of line by line. Comment lines are skipped; blank lines do not break a pattern.
 */
export function pattern({ lines }: FeatureContext): FeatureValues {
  const rows = lines.filter(isStructural);
  const n = rows.length;
  if (n < 2) return { repeat_share: 0, prefix_share: 0, shape_entropy: 0 };
  const sigs = rows.map(signature);
  const pre = rows.map(prefixKey);
  let rep = 0;
  let prefix = 0;
  for (let i = 0; i < n; i++) {
    const same = (j: number) => j >= 0 && j < n && rows[j].indent === rows[i].indent && sigs[j] === sigs[i];
    if (same(i - 1) || same(i + 1)) rep++;
    if ((i > 0 && pre[i - 1] === pre[i]) || (i + 1 < n && pre[i + 1] === pre[i])) prefix++;
  }
  const counts = new Map<string, number>();
  for (const s of sigs) counts.set(s, (counts.get(s) ?? 0) + 1);
  let h = 0;
  for (const c of counts.values()) h -= (c / n) * Math.log2(c / n);
  return { repeat_share: rep / n, prefix_share: prefix / n, shape_entropy: h / Math.log2(n) };
}
