import { codeText, type GridLine, isStructural } from '../grid/grid.js';

/**
 * A block of the indentation tree: a header line, the lines indented deeper than it, and any
 * same-indent continuation (`} else {`, `): Foo {`, a lone `{`) or closer (`}`, `});`, `end`, `</div>`).
 */
export interface Block {
  /** Index of the header line. */
  header: number;
  /** Exclusive end index, trailing blank lines trimmed. */
  end: number;
  indent: number;
  children: Block[];
}

const CLOSING = ')]}';
const OPENING = '([{';
const END_WORD = /^(end\w*|fi|done|esac|wend|loop|next)\b[\s;,)\]}]*$/i;

/**
 * `} else {`, `) {`, `): Promise<X> {`, `) -> int:`, `> {` (end of a multi-line generic list), or a line of
 * only opening brackets (Allman `{`).
 */
export function isContinuation(l: GridLine): boolean {
  const code = codeText(l);
  if (!code) return false;
  if (/^[([{]+$/.test(code)) return true;
  const last = code[code.length - 1];
  return (CLOSING.includes(code[0]) || code[0] === '>') && (OPENING.includes(last) || last === ':');
}

/** `}`, `});`, `}, [deps]);`, `]`, `)`, `end`, `endif;`, `</div>`: closes the block at its header's indent. */
export function isCloser(l: GridLine): boolean {
  const code = codeText(l);
  if (!code) return false;
  if (code.startsWith('</')) return true;
  if (END_WORD.test(code)) return true;
  return CLOSING.includes(code[0]);
}

/** Advance past lines deeper than `indent`. Non-structural lines are only taken if a deeper structural line follows. */
function extendDeeper(lines: GridLine[], from: number, to: number, indent: number): number {
  let last = from;
  for (let k = from; k < to; k++) {
    const l = lines[k];
    if (!isStructural(l)) continue;
    if (l.indent <= indent) break;
    last = k + 1;
  }
  return last;
}

function nextStructural(lines: GridLine[], from: number, to: number): number {
  for (let k = from; k < to; k++) if (isStructural(lines[k])) return k;
  return -1;
}

/**
 * Where the block headed by line `header` ends: its deeper lines, then any same-indent continuations
 * (each with its own deeper lines), then at most one same-indent closer.
 */
function blockExtent(lines: GridLine[], header: number, to: number): number {
  const indent = lines[header].indent;
  let end = extendDeeper(lines, header + 1, to, indent);

  for (;;) {
    const next = nextStructural(lines, end, to);
    if (next === -1 || lines[next].indent !== indent) return end;
    if (!isContinuation(lines[next])) return isCloser(lines[next]) ? next + 1 : end;
    end = extendDeeper(lines, next + 1, to, indent);
  }
}

/** Pull `end` back over trailing blank lines, keeping at least the header. */
function trimTrailingBlanks(lines: GridLine[], header: number, end: number): number {
  let trimmed = end;
  while (trimmed > header + 1 && lines[trimmed - 1].blank) trimmed--;
  return trimmed;
}

function scan(lines: GridLine[], from: number, to: number, parentIndent: number): Block[] {
  const blocks: Block[] = [];
  let i = from;

  while (i < to) {
    const line = lines[i];
    if (!isStructural(line) || line.indent <= parentIndent) {
      i++;
      continue;
    }

    const extent = blockExtent(lines, i, to);
    const end = trimTrailingBlanks(lines, i, extent);
    blocks.push({ header: i, end, indent: line.indent, children: scan(lines, i + 1, end, line.indent) });
    i = Math.max(extent, i + 1);
  }

  return blocks;
}

export function buildBlocks(lines: GridLine[]): Block[] {
  return scan(lines, 0, lines.length, -1);
}

export function blockSize(b: Block): number {
  return b.end - b.header;
}
