import { Cls } from './classes.js';

export interface GridLine {
  /** Line text with tabs expanded, so each char is one cell. */
  text: string;
  /** One L0 class per cell. */
  cls: Uint8Array;
  /** Leading space cells. */
  indent: number;
  /** Non-space cells. */
  ink: number;
  blank: boolean;
  /** Every ink cell is a comment. */
  commentOnly: boolean;
  /** Every ink cell is inside a string (e.g. the middle of a multi-line literal). */
  stringOnly: boolean;
}

export interface Grid {
  lines: GridLine[];
  tabWidth: number;
}

type Mode = { kind: 'code' } | { kind: 'block' } | { kind: 'mstr'; delim: string };

const BRACKETS = new Set(['(', ')', '[', ']', '{', '}']);

export function expandTabs(line: string, tabWidth: number): string {
  if (!line.includes('\t')) return line;
  let out = '';
  for (const ch of line) {
    if (ch === '\t') out += ' '.repeat(tabWidth - (out.length % tabWidth));
    else out += ch;
  }
  return out;
}

function isWordStart(text: string, i: number): boolean {
  const code = text.charCodeAt(i);
  if (code < 128) return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95 || code === 36;
  return /\p{L}/u.test(text[i]);
}

function isDigit(text: string, i: number): boolean {
  const code = text.charCodeAt(i);
  return code >= 48 && code <= 57;
}

function isWordChar(text: string, i: number): boolean {
  return isWordStart(text, i) || isDigit(text, i);
}

function isSpace(text: string, i: number): boolean {
  const code = text.charCodeAt(i);
  return code === 32 || code === 9 || code === 0xa0 || code === 0xfeff;
}

/** Scan a string body from `i` until `delim` (with backslash escapes). Returns the end index and whether it closed. */
function scanString(text: string, i: number, delim: string): { end: number; closed: boolean } {
  let pos = i;
  while (pos < text.length) {
    if (text[pos] === '\\') {
      pos += 2;
      continue;
    }
    if (text.startsWith(delim, pos)) return { end: pos + delim.length, closed: true };
    pos++;
  }
  return { end: text.length, closed: false };
}

const CODE_MODE: Mode = { kind: 'code' };
const BLOCK_MODE: Mode = { kind: 'block' };

/** One line being classified: its cells, the cursor, and the mode carried over from the line before. */
interface LineState {
  text: string;
  cls: Uint8Array;
  pos: number;
  mode: Mode;
}

function fill(line: LineState, from: number, to: number, cls: number): void {
  const end = Math.min(to, line.text.length);
  for (let i = from; i < end; i++) line.cls[i] = cls;
}

function markCell(line: LineState, cls: number): void {
  line.cls[line.pos] = cls;
  line.pos++;
}

function fillRest(line: LineState, cls: number): void {
  fill(line, line.pos, line.text.length, cls);
  line.pos = line.text.length;
}

/** Inside a block comment: run to its close and go back to code, or take the rest of the line. */
function continueBlockComment(line: LineState): void {
  const close = line.text.indexOf('*/', line.pos);
  if (close === -1) return fillRest(line, Cls.Comment);

  fill(line, line.pos, close + 2, Cls.Comment);
  line.pos = close + 2;
  line.mode = CODE_MODE;
}

/** Inside a multi-line string: run to its closing `delim` and go back to code, or take the rest of it. */
function continueMultilineString(line: LineState, delim: string): void {
  const { end, closed } = scanString(line.text, line.pos, delim);
  fill(line, line.pos, end, Cls.String);
  line.pos = end;
  if (closed) line.mode = CODE_MODE;
}

function openBlockComment(line: LineState): void {
  fill(line, line.pos, line.pos + 2, Cls.Comment);
  line.pos += 2;
  line.mode = BLOCK_MODE;
}

/** `#` comments: at line start or after a space, followed by space/`!`/`#`/EOL. Not `#[attr]`, `#{x}`, `#fff`. */
function isHashComment(text: string, i: number): boolean {
  if (text[i] !== '#') return false;
  const afterSpace = i === 0 || isSpace(text, i - 1);
  const beforeSpace = i + 1 >= text.length || ' !#'.includes(text[i + 1]);
  return afterSpace && beforeSpace;
}

/** `//`, `#` or `<!--`: a comment that runs to the end of the line. */
function isLineComment(text: string, i: number): boolean {
  if (text[i] === '/' && text[i + 1] === '/') return true;
  if (isHashComment(text, i)) return true;
  return text.startsWith('<!--', i);
}

function isTripleQuote(text: string, i: number): boolean {
  return text.startsWith('"""', i) || text.startsWith("'''", i);
}

/**
 * A string opened by `delim`. A multi-line one (triple quotes, backtick) left open carries over to the next
 * line; a single-line one left open (an apostrophe in prose) only runs to the end of the line.
 */
function stringLiteral(line: LineState, delim: string, multiline: boolean): void {
  const { end, closed } = scanString(line.text, line.pos + delim.length, delim);
  fill(line, line.pos, end, Cls.String);
  line.pos = end;
  if (multiline && !closed) line.mode = { kind: 'mstr', delim };
}

function word(line: LineState): void {
  const { text } = line;
  let end = line.pos + 1;
  while (end < text.length && isWordChar(text, end)) end++;
  fill(line, line.pos, end, Cls.Word);
  line.pos = end;
}

/** A `.` followed by a digit, inside a number (`3.14`). */
function isDecimalPoint(text: string, i: number): boolean {
  return text[i] === '.' && i + 1 < text.length && isDigit(text, i + 1);
}

function number(line: LineState): void {
  const { text } = line;
  let end = line.pos + 1;
  while (end < text.length && (isWordChar(text, end) || isDecimalPoint(text, end))) end++;
  fill(line, line.pos, end, Cls.Digit);
  line.pos = end;
}

/** Classify the token at the cursor, in code mode. */
function codeToken(line: LineState): void {
  const { text, pos } = line;
  const char = text[pos];

  if (isSpace(text, pos)) return markCell(line, Cls.Space);
  if (char === '/' && text[pos + 1] === '*') return openBlockComment(line);
  if (isLineComment(text, pos)) return fillRest(line, Cls.Comment);
  if (isTripleQuote(text, pos)) return stringLiteral(line, text.slice(pos, pos + 3), true);
  if (char === '`') return stringLiteral(line, '`', true);
  if (char === '"' || char === "'") return stringLiteral(line, char, false);
  if (isWordStart(text, pos)) return word(line);
  if (isDigit(text, pos)) return number(line);
  markCell(line, BRACKETS.has(char) ? Cls.Bracket : Cls.Symbol);
}

function classifyLine(text: string, start: Mode): { cls: Uint8Array; mode: Mode } {
  const line: LineState = { text, cls: new Uint8Array(text.length), pos: 0, mode: start };

  while (line.pos < text.length) {
    if (line.mode.kind === 'block') continueBlockComment(line);
    else if (line.mode.kind === 'mstr') continueMultilineString(line, line.mode.delim);
    else codeToken(line);
  }

  return { cls: line.cls, mode: line.mode };
}

function makeLine(text: string, cls: Uint8Array): GridLine {
  let indent = 0;
  while (indent < text.length && text[indent] === ' ') indent++;
  let ink = 0;
  let comment = 0;
  let str = 0;
  for (let k = 0; k < text.length; k++) {
    if (text[k] === ' ' || cls[k] === Cls.Space) continue;
    ink++;
    if (cls[k] === Cls.Comment) comment++;
    else if (cls[k] === Cls.String) str++;
  }
  return {
    text,
    cls,
    indent,
    ink,
    blank: ink === 0,
    commentOnly: ink > 0 && comment === ink,
    stringOnly: ink > 0 && str === ink,
  };
}

export function buildGrid(source: string, tabWidth = 4): Grid {
  const raw = source.replace(/\r\n?/g, '\n').split('\n');
  if (raw.length > 1 && raw[raw.length - 1] === '') raw.pop();
  let mode: Mode = { kind: 'code' };
  const lines = raw.map((r) => {
    const text = expandTabs(r.replace(/\s+$/, ''), tabWidth);
    const res = classifyLine(text, mode);
    mode = res.mode;
    return makeLine(text, res.cls);
  });
  return { lines, tabWidth };
}

/** A line that carries structure: not blank, not only comment, not only string body. */
export function isStructural(l: GridLine): boolean {
  return !l.blank && !l.commentOnly && !l.stringOnly;
}

/** The line's code text: everything not classed as comment, trimmed. */
export function codeText(l: GridLine): string {
  let out = '';
  for (let k = 0; k < l.text.length; k++) out += l.cls[k] === Cls.Comment ? ' ' : l.text[k];
  return out.trim();
}
