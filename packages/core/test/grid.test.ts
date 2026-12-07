import { describe, expect, it } from 'vitest';
import { Cls } from '../src/grid/classes.js';
import { buildGrid, expandTabs, isStructural } from '../src/grid/grid.js';

const classes = (src: string, line = 0) => {
  const l = buildGrid(src).lines[line];
  return [...l.text].map((_, k) => l.cls[k]);
};

const spanOf = (src: string, needle: string, line = 0) => {
  const l = buildGrid(src).lines[line];
  const at = l.text.indexOf(needle);
  return [...l.cls.slice(at, at + needle.length)];
};

describe('grid', () => {
  it('expands tabs to the next tab stop', () => {
    expect(expandTabs('\tx', 4)).toBe('    x');
    expect(expandTabs('ab\tx', 4)).toBe('ab  x');
  });

  it('classes words, digits, symbols and brackets', () => {
    expect(classes('a1 = f(2);')).toEqual([
      Cls.Word, Cls.Word, Cls.Space, Cls.Symbol, Cls.Space, Cls.Word, Cls.Bracket, Cls.Digit, Cls.Bracket, Cls.Symbol,
    ]);
  });

  it('keeps comment markers inside strings as string', () => {
    const src = 'const u = "http://x"; // note';
    expect(new Set(spanOf(src, '"http://x"'))).toEqual(new Set([Cls.String]));
    expect(new Set(spanOf(src, '// note'))).toEqual(new Set([Cls.Comment]));
  });

  it('tracks block comments across lines', () => {
    const g = buildGrid('/**\n * doc\n */\nx = 1');
    expect(g.lines.slice(0, 3).every((l) => l.commentOnly)).toBe(true);
    expect(isStructural(g.lines[3])).toBe(true);
  });

  it('treats `# ` as a comment but not PHP attributes or colours', () => {
    expect(buildGrid('# note').lines[0].commentOnly).toBe(true);
    expect(buildGrid('#[Route]').lines[0].commentOnly).toBe(false);
    expect(new Set(spanOf('color: #fff;', '#fff'))).not.toContain(Cls.Comment);
  });

  it('tracks multi-line strings (docstrings, template literals)', () => {
    const g = buildGrid('x = """a\n  b\nc"""\ny = `p\n q`;\nz = 1');
    expect(g.lines[1].stringOnly).toBe(true);
    expect(g.lines[2].stringOnly).toBe(true);
    expect(g.lines[4].stringOnly).toBe(false); // the literal closes, then `;` is code
    expect(g.lines[5].cls[0]).toBe(Cls.Word);
  });

  it('an apostrophe in prose only runs to the end of its line', () => {
    const g = buildGrid("<p>Don't go</p>\n<b>x</b>");
    expect(g.lines[1].cls[1]).toBe(Cls.Word);
  });
});
