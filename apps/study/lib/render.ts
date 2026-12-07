import { tokenize, type Tok } from 'skimlint/highlight';

/**
 * skimlint's tokenizer colours code with its JetBrains-dark theme. Each of those colours stands for one token
 * role, so the page swaps colours per theme by giving every token its role class instead of an inline colour.
 * The keys must match the palette in packages/core/src/highlight/theme.ts.
 */
const ROLE_BY_COLOR: Record<string, string> = {
  '#BCBEC4': 'p', // plain text, punctuation, types
  '#CF8E6D': 'k', // keywords, built-in constants
  '#6AAB73': 's', // strings
  '#2AACB8': 'n', // numbers
  '#7A7E85': 'c', // comments
  '#5F826B': 'd', // doc comments
  '#56A8F5': 'f', // function names
  '#C77DBB': 'm', // variables, properties, constants
  '#D5B778': 't', // markup tags, components
  '#B3AE60': 'a', // decorators, attributes
};

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function tokenHtml(token: Tok): string {
  const role = ROLE_BY_COLOR[token.color.toUpperCase()];
  const italic = token.italic ? ' i' : '';
  if (role === 'p' && !token.italic) return escapeHtml(token.text);
  if (role) return `<span class="${role}${italic}">${escapeHtml(token.text)}</span>`;
  return `<span style="color:${token.color}"${italic ? ' class="i"' : ''}>${escapeHtml(token.text)}</span>`;
}

/** Highlighted rows as HTML with line numbers; colours come from the code theme's CSS. */
export function rowsHtml(rows: Tok[][]): string {
  return rows.map((row, index) => `<span class="ln">${index + 1}</span>${row.map(tokenHtml).join('')}`).join('\n');
}

const cache = globalThis as typeof globalThis & { __studyHtml?: Map<string, string> };
const CACHE_LIMIT = 2000;

/** A unit's highlighted HTML, cached per unit id (oldest entry dropped when the cache is full). */
export async function unitHtml(id: string, text: string, ext: string, draw: (rows: Tok[][]) => string = rowsHtml): Promise<string> {
  cache.__studyHtml ??= new Map();
  const hit = cache.__studyHtml.get(id);
  if (hit !== undefined) return hit;
  const html = draw(await tokenize(text, ext));
  if (cache.__studyHtml.size >= CACHE_LIMIT) {
    const oldest = cache.__studyHtml.keys().next().value;
    if (oldest !== undefined) cache.__studyHtml.delete(oldest);
  }
  cache.__studyHtml.set(id, html);
  return html;
}

/**
 * The squint view: every run of non-space characters becomes a bar in its token's colour, at the same place and
 * width as the text, so the outline is exactly the code's. The letters are replaced, not hidden.
 */
export function rowsSquint(rows: Tok[][]): string {
  return rows
    .map((row, index) => {
      const cells = row
        .map((token) => {
          const role = ROLE_BY_COLOR[token.color.toUpperCase()] ?? 'p';
          return token.text.replace(/\S+/g, (word) => `<b class="${role}">${'x'.repeat(word.length)}</b>`);
        })
        .join('');
      return `<span class="ln">${index + 1}</span>${cells}`;
    })
    .join('\n');
}

/** A unit's squint view, cached per unit id like the code view. */
export async function unitSquint(id: string, text: string, ext: string): Promise<string> {
  return unitHtml(`squint:${id}`, text, ext, rowsSquint);
}
