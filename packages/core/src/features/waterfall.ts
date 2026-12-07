import { Cls } from '../grid/classes.js';
import { codeText, type GridLine, isStructural } from '../grid/grid.js';
import type { FeatureContext, FeatureValues } from './context.js';

/** Continuation lines led by a member/chain operator: fluent chains (`->where()`, `.map()`). */
const CHAIN = ['?->', '?.', '->', '|>', '.'];
/** Continuation lines led by a condition/combination operator: ternary ladders, boolean ladders, unions. */
const CASCADE = ['??', '?', ':', '&&', '||', '|', '&', '+'];

export function leadingOperator(code: string): 'chain' | 'cascade' | null {
  if (code.startsWith('...') || code.startsWith('::')) return null;
  for (const op of CHAIN) if (code.startsWith(op)) return 'chain';
  for (const op of CASCADE) if (code.startsWith(op)) return 'cascade';
  return null;
}

function longestRun(lines: GridLine[], kind: 'chain' | 'cascade'): number {
  let best = 0;
  let run = 0;
  for (const l of lines) {
    if (l.blank) {
      run = 0;
      continue;
    }
    if (!isStructural(l)) continue;
    if (leadingOperator(codeText(l)) === kind) best = Math.max(best, ++run);
    else run = 0;
  }
  return best;
}

/** Most standalone ` ? ` marks (ternaries) on one line, counting code cells only. */
function inlineTernaryMax(lines: GridLine[]): number {
  let best = 0;
  for (const l of lines) {
    let n = 0;
    for (let k = 1; k < l.text.length - 1; k++) {
      if (l.text[k] === '?' && l.cls[k] === Cls.Symbol && l.text[k - 1] === ' ' && l.text[k + 1] === ' ') n++;
    }
    best = Math.max(best, n);
  }
  return best;
}

/** Inline `&&`, `||`, `??` and standalone ` ? ` in code cells, per non-blank line. */
function logicPerLine(lines: GridLine[]): number {
  let ops = 0;
  let inked = 0;
  for (const l of lines) {
    if (l.blank) continue;
    inked++;
    const t = l.text;
    for (let k = 0; k < t.length - 1; k++) {
      if (l.cls[k] !== Cls.Symbol) continue;
      const two = t.slice(k, k + 2);
      if (two === '&&' || two === '||' || two === '??') {
        ops++;
        k++;
      } else if (t[k] === '?' && t[k - 1] === ' ' && t[k + 1] === ' ') ops++;
    }
  }
  return inked ? ops / inked : 0;
}

/** Cascades: runs of lines that start with an operator, which read as a waterfall. */
export function waterfall({ lines }: FeatureContext): FeatureValues {
  return {
    cascade_run_max: longestRun(lines, 'cascade'),
    chain_run_max: longestRun(lines, 'chain'),
    inline_ternary_max: inlineTernaryMax(lines),
    logic_per_line: logicPerLine(lines),
  };
}
