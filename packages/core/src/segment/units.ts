import { codeText, type GridLine } from '../grid/grid.js';
import { type Block, blockSize, buildBlocks } from './blocks.js';
import { inferIndentUnit } from './indent.js';

/** A rankable unit: a function-like block found from indentation alone. */
export interface Unit {
  /** Inclusive start line index. */
  start: number;
  /** Exclusive end line index. */
  end: number;
  /** Header indent in cells. */
  indent: number;
}

export interface SegmentOptions {
  /** Smallest unit, in lines. */
  minLines: number;
}

export const DEFAULT_SEGMENT: SegmentOptions = { minLines: 4 };

/**
 * Words that open a *container* (a block whose children are the units) across languages:
 * classes, modules, namespaces and test suites. Shared vocabulary, like comment markers. There is
 * no per-language logic: the same list applies to every file.
 */
export const CONTAINER_WORDS = new Set([
  'class', 'interface', 'trait', 'enum', 'struct', 'impl', 'module', 'namespace', 'object',
  'extension', 'protocol', 'record', 'mixin', 'describe', 'context', 'suite',
]);

/** Only the header's lead-in counts: the words before the first `(`, `{`, `=` or `:`. */
export function isContainerHeader(header: string): boolean {
  const lead = header.split(/[({=:]/, 1)[0];
  return lead
    .split(/[^\p{L}\d_$]+/u)
    .slice(0, 6)
    .some((w) => CONTAINER_WORDS.has(w));
}

function select(lines: GridLine[], blocks: Block[], opt: SegmentOptions, out: Unit[]): void {
  for (const b of blocks) {
    if (isContainerHeader(codeText(lines[b.header]))) {
      select(lines, b.children, opt, out);
      continue;
    }
    if (blockSize(b) >= opt.minLines) out.push({ start: b.header, end: b.end, indent: b.indent });
  }
}

export interface Segmentation {
  indentUnit: number;
  blocks: Block[];
  units: Unit[];
}

/** Top-level blocks are units unless they are containers, which are descended into (recursively). */
export function segment(lines: GridLine[], opt: SegmentOptions = DEFAULT_SEGMENT): Segmentation {
  const blocks = buildBlocks(lines);
  const units: Unit[] = [];
  select(lines, blocks, opt, units);
  return { indentUnit: inferIndentUnit(lines), blocks, units };
}
