import type { BundledLanguage, HighlighterGeneric, ThemedToken } from 'shiki';
import { IDE_FG, jetbrainsDark } from './theme.js';

/** File extension → Shiki grammar. Unknown extensions fall back to plain text (L0 still works). */
const LANGS: Record<string, BundledLanguage> = {
  php: 'php', ts: 'typescript', tsx: 'tsx', js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'jsx',
  vue: 'vue', svelte: 'svelte', py: 'python', rb: 'ruby', go: 'go', rs: 'rust', java: 'java', kt: 'kotlin',
  kts: 'kotlin', scala: 'scala', cs: 'csharp', swift: 'swift', c: 'c', h: 'c', cc: 'cpp', cpp: 'cpp', hpp: 'cpp',
  dart: 'dart', ex: 'elixir', exs: 'elixir', lua: 'lua', sh: 'shellscript', bash: 'shellscript', zsh: 'shellscript',
  sql: 'sql', groovy: 'groovy',
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let highlighter: Promise<HighlighterGeneric<BundledLanguage, any>> | null = null;
const loaded = new Set<string>();

// Shiki is loaded on first use, so the scoring paths (hook, check, explain, LSP) never need it installed.
async function createJetbrainsHighlighter() {
  const { createHighlighter } = await import('shiki');
  return createHighlighter({ themes: [jetbrainsDark], langs: [] });
}

async function get(lang: BundledLanguage) {
  highlighter ??= createJetbrainsHighlighter();
  const h = await highlighter;
  if (!loaded.has(lang)) {
    await h.loadLanguage(lang);
    loaded.add(lang);
  }
  return h;
}

export interface Tok {
  text: string;
  color: string;
  italic: boolean;
}

/**
 * Highlight a unit the way an editor would. A unit cut out of a file loses its context (PHP needs `<?php`,
 * a method needs its class), so the snippet is wrapped in a minimal context and the wrapper lines dropped.
 */
export async function tokenize(text: string, ext: string): Promise<Tok[][]> {
  const lang = LANGS[ext];
  const lines = text.split('\n');
  if (!lang) return lines.map(plainRow);

  const { before, after } = wrapperFor(lang, lines[0] ?? '');
  const source = [...before, ...lines, ...after].join('\n');
  const highlighter = await get(lang);
  const rows = highlighter.codeToTokensBase(source, { lang, theme: 'jetbrains-dark' });

  const unitRows = rows.slice(before.length, before.length + lines.length);
  return unitRows.map((row: ThemedToken[]) => row.map(toTok));
}

/** Grammars that need a class around an indented snippet (a method cut out of its class). */
const CLASS_LANGS: string[] = ['php', 'typescript', 'tsx', 'javascript', 'jsx'];

/** The context lines a snippet needs before and after it to highlight like the file it came from. */
function wrapperFor(lang: BundledLanguage, firstLine: string): { before: string[]; after: string[] } {
  const before: string[] = [];
  const after: string[] = [];
  if (lang === 'php') before.push('<?php');

  const indented = /^\s+\S/.test(firstLine);
  if (indented && CLASS_LANGS.includes(lang)) {
    before.push('class __Wrap__ {');
    after.push('}');
  }
  return { before, after };
}

/** A line of an unknown language: one token in the IDE's plain colour. */
const plainRow = (line: string): Tok[] => [{ text: line, color: IDE_FG, italic: false }];

function toTok(token: ThemedToken): Tok {
  const italic = Boolean((token.fontStyle ?? 0) & 1);
  return { text: token.content, color: token.color ?? IDE_FG, italic };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Code as the IDE shows it, with line numbers. */
export function tokensHtml(rows: Tok[][]): string {
  return rows
    .map(
      (row, i) =>
        `<span class="ln">${i + 1}</span>` +
        row.map((t) => `<span style="color:${t.color}${t.italic ? ';font-style:italic' : ''}">${esc(t.text)}</span>`).join(''),
    )
    .join('\n');
}

/** The squint view in IDE colours: every token becomes a bar of its own colour, letters gone. */
export function tokensThumbnail(rows: Tok[][], cellW = 7.22, cellH = 18, barRatio = 0.5): string {
  const barHeight = cellH * barRatio;
  const barOffset = (cellH - barHeight) / 2;
  const pathsByColor = new Map<string, string[]>();

  let widest = 0;
  rows.forEach((row, rowIndex) => {
    const top = rowIndex * cellH + barOffset;
    for (const word of inkWords(row)) {
      const path = barPath(word.column * cellW, top, word.length * cellW, barHeight);
      if (!pathsByColor.has(word.color)) pathsByColor.set(word.color, []);
      pathsByColor.get(word.color)!.push(path);
      widest = Math.max(widest, word.column + word.length);
    }
  });

  const width = Math.ceil(Math.max(40, widest) * cellW);
  const height = Math.ceil(Math.max(1, rows.length) * cellH);
  const colorPaths = [...pathsByColor];
  const body = colorPaths.map(([color, paths]) => `<path fill="${color}" d="${paths.join('')}"/>`).join('');

  const size = `viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"`;
  return `<svg class="thumb" ${size} xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
}

interface InkWord {
  color: string;
  column: number;
  length: number;
}

/** Every run of non-space characters in a row, with its column and its token's colour. */
function* inkWords(row: Tok[]): Generator<InkWord> {
  let column = 0;
  for (const token of row) {
    for (const match of token.text.matchAll(/\S+/g)) {
      yield { color: token.color, column: column + (match.index ?? 0), length: match[0].length };
    }
    column += token.text.length;
  }
}

const round2 = (value: number) => Math.round(value * 100) / 100;

/** An SVG path for one bar, coordinates rounded to two decimals. */
function barPath(left: number, top: number, width: number, height: number): string {
  const roundedWidth = round2(width);
  return `M${round2(left)} ${round2(top)}h${roundedWidth}v${round2(height)}h-${roundedWidth}z`;
}
