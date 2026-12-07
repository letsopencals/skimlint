/**
 * Which corpus units are worth showing to a voter. The segmenter cuts any block of 4+ lines, so the pool also
 * holds import lists, type declarations, preprocessor fragments and macro bodies. Nobody reads those the way they
 * read a function, and pairing one with a function decides the vote by itself.
 *
 * The test is a cross-language vocabulary applied identically to every file, like the container words in
 * segment/units.ts: no parser and no per-language rule.
 */

/** A header starting with one of these is not a function: imports, control flow, preprocessor, closing brackets. */
const NOT_A_FUNCTION = new RegExp(
  '^\\s*(' +
    [
      'import\\b', 'from\\s+\\S+\\s+import\\b', 'use\\s', 'using\\s', 'package\\b', 'require\\b', 'include\\b', 'extern\\b',
      'mod\\s+\\w+\\s*;', 'namespace\\b', 'module\\b', '#', 'where\\b', 'if\\b', 'elif\\b', 'else\\b', 'for\\b', 'while\\b',
      'switch\\b', 'try\\b', 'catch\\b', 'do\\b', 'case\\b', 'match\\b', 'loop\\b', 'with\\b', '(export\\s+)?type\\s',
      '[\\]})]', '["\'`]',
    ].join('|') +
    ')',
);

/** A signature: a name followed by a parameter list, an arrow, or a definition keyword. */
const SIGNATURE = /[\w$>\]]\s*\(|=\s*(async\s+)?\(|=>|\b(fn|func|def|function|fun|sub|lambda|proc)\b/;

/** A macro invocation used as a block (`cfg_not_io_driver! {`): generated code, not a function. */
const MACRO_BLOCK = /^\s*[\w:]+!\s*[{([]/;

/** Lines that only import or list module names. */
const IMPORT_LINE = /^\s*(import\b|from\s+\S+\s+import\b|use\s|using\s|require\b|#include|package\s|["'][^"']*["'],?\s*$|\w+\s+"[^"]+"\s*$|[)\]}];?\s*$)/;

const isNoise = (line: string) => {
  const text = line.trim();
  return !text || /^(\/\/|\/\*|\*|#\[|@\w|"""|''')/.test(text);
};

/** The first two code lines (comments, attributes and decorators skipped), joined: a signature may wrap. */
function header(text: string): string {
  const lines = text.split('\n').filter((line) => !isNoise(line));
  return lines.slice(0, 2).join(' ');
}

/** True when a unit reads as a function or method: it opens with a signature and isn't mostly imports. */
export function isFunctionLike(text: string): boolean {
  const head = header(text);
  if (!head || NOT_A_FUNCTION.test(head) || MACRO_BLOCK.test(head) || !SIGNATURE.test(head)) return false;
  const lines = text.split('\n').filter((line) => line.trim());
  const imports = lines.filter((line) => IMPORT_LINE.test(line)).length;
  return imports / lines.length < 0.6;
}
