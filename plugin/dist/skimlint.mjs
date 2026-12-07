#!/usr/bin/env node
import { createRequire as __skimlintCreateRequire } from 'node:module';
const require = __skimlintCreateRequire(import.meta.url);
var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/config.ts
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
function loadConfig(dir = process.cwd()) {
  const file = join(dir, "skimlint.config.json");
  const raw = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  return { viewport: { ...DEFAULT_VIEWPORT, ...raw.viewport } };
}
function parseViewport(s) {
  const m = /^(\d+)x(\d+)$/i.exec(s.trim());
  if (!m) throw new Error(`viewport must look like 110x45, got "${s}"`);
  return { cols: Number(m[1]), rows: Number(m[2]) };
}
var DEFAULT_VIEWPORT;
var init_config = __esm({
  "src/config.ts"() {
    "use strict";
    DEFAULT_VIEWPORT = { cols: 120, rows: 50 };
  }
});

// src/grid/classes.ts
var Cls;
var init_classes = __esm({
  "src/grid/classes.ts"() {
    "use strict";
    Cls = {
      Space: 0,
      Word: 1,
      Digit: 2,
      Symbol: 3,
      Bracket: 4,
      String: 5,
      Comment: 6
    };
  }
});

// src/grid/grid.ts
function expandTabs(line, tabWidth) {
  if (!line.includes("	")) return line;
  let out2 = "";
  for (const ch of line) {
    if (ch === "	") out2 += " ".repeat(tabWidth - out2.length % tabWidth);
    else out2 += ch;
  }
  return out2;
}
function isWordStart(text, i) {
  const code = text.charCodeAt(i);
  if (code < 128) return code >= 65 && code <= 90 || code >= 97 && code <= 122 || code === 95 || code === 36;
  return new RegExp("\\p{L}", "u").test(text[i]);
}
function isDigit(text, i) {
  const code = text.charCodeAt(i);
  return code >= 48 && code <= 57;
}
function isWordChar(text, i) {
  return isWordStart(text, i) || isDigit(text, i);
}
function isSpace(text, i) {
  const code = text.charCodeAt(i);
  return code === 32 || code === 9 || code === 160 || code === 65279;
}
function scanString(text, i, delim) {
  let pos = i;
  while (pos < text.length) {
    if (text[pos] === "\\") {
      pos += 2;
      continue;
    }
    if (text.startsWith(delim, pos)) return { end: pos + delim.length, closed: true };
    pos++;
  }
  return { end: text.length, closed: false };
}
function fill(line, from, to, cls) {
  const end = Math.min(to, line.text.length);
  for (let i = from; i < end; i++) line.cls[i] = cls;
}
function markCell(line, cls) {
  line.cls[line.pos] = cls;
  line.pos++;
}
function fillRest(line, cls) {
  fill(line, line.pos, line.text.length, cls);
  line.pos = line.text.length;
}
function continueBlockComment(line) {
  const close = line.text.indexOf("*/", line.pos);
  if (close === -1) return fillRest(line, Cls.Comment);
  fill(line, line.pos, close + 2, Cls.Comment);
  line.pos = close + 2;
  line.mode = CODE_MODE;
}
function continueMultilineString(line, delim) {
  const { end, closed } = scanString(line.text, line.pos, delim);
  fill(line, line.pos, end, Cls.String);
  line.pos = end;
  if (closed) line.mode = CODE_MODE;
}
function openBlockComment(line) {
  fill(line, line.pos, line.pos + 2, Cls.Comment);
  line.pos += 2;
  line.mode = BLOCK_MODE;
}
function isHashComment(text, i) {
  if (text[i] !== "#") return false;
  const afterSpace = i === 0 || isSpace(text, i - 1);
  const beforeSpace = i + 1 >= text.length || " !#".includes(text[i + 1]);
  return afterSpace && beforeSpace;
}
function isLineComment(text, i) {
  if (text[i] === "/" && text[i + 1] === "/") return true;
  if (isHashComment(text, i)) return true;
  return text.startsWith("<!--", i);
}
function isTripleQuote(text, i) {
  return text.startsWith('"""', i) || text.startsWith("'''", i);
}
function stringLiteral(line, delim, multiline) {
  const { end, closed } = scanString(line.text, line.pos + delim.length, delim);
  fill(line, line.pos, end, Cls.String);
  line.pos = end;
  if (multiline && !closed) line.mode = { kind: "mstr", delim };
}
function word(line) {
  const { text } = line;
  let end = line.pos + 1;
  while (end < text.length && isWordChar(text, end)) end++;
  fill(line, line.pos, end, Cls.Word);
  line.pos = end;
}
function isDecimalPoint(text, i) {
  return text[i] === "." && i + 1 < text.length && isDigit(text, i + 1);
}
function number(line) {
  const { text } = line;
  let end = line.pos + 1;
  while (end < text.length && (isWordChar(text, end) || isDecimalPoint(text, end))) end++;
  fill(line, line.pos, end, Cls.Digit);
  line.pos = end;
}
function codeToken(line) {
  const { text, pos } = line;
  const char = text[pos];
  if (isSpace(text, pos)) return markCell(line, Cls.Space);
  if (char === "/" && text[pos + 1] === "*") return openBlockComment(line);
  if (isLineComment(text, pos)) return fillRest(line, Cls.Comment);
  if (isTripleQuote(text, pos)) return stringLiteral(line, text.slice(pos, pos + 3), true);
  if (char === "`") return stringLiteral(line, "`", true);
  if (char === '"' || char === "'") return stringLiteral(line, char, false);
  if (isWordStart(text, pos)) return word(line);
  if (isDigit(text, pos)) return number(line);
  markCell(line, BRACKETS.has(char) ? Cls.Bracket : Cls.Symbol);
}
function classifyLine(text, start) {
  const line = { text, cls: new Uint8Array(text.length), pos: 0, mode: start };
  while (line.pos < text.length) {
    if (line.mode.kind === "block") continueBlockComment(line);
    else if (line.mode.kind === "mstr") continueMultilineString(line, line.mode.delim);
    else codeToken(line);
  }
  return { cls: line.cls, mode: line.mode };
}
function makeLine(text, cls) {
  let indent = 0;
  while (indent < text.length && text[indent] === " ") indent++;
  let ink = 0;
  let comment = 0;
  let str = 0;
  for (let k = 0; k < text.length; k++) {
    if (text[k] === " " || cls[k] === Cls.Space) continue;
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
    stringOnly: ink > 0 && str === ink
  };
}
function buildGrid(source, tabWidth = 4) {
  const raw = source.replace(/\r\n?/g, "\n").split("\n");
  if (raw.length > 1 && raw[raw.length - 1] === "") raw.pop();
  let mode = { kind: "code" };
  const lines = raw.map((r) => {
    const text = expandTabs(r.replace(/\s+$/, ""), tabWidth);
    const res = classifyLine(text, mode);
    mode = res.mode;
    return makeLine(text, res.cls);
  });
  return { lines, tabWidth };
}
function isStructural(l) {
  return !l.blank && !l.commentOnly && !l.stringOnly;
}
function codeText(l) {
  let out2 = "";
  for (let k = 0; k < l.text.length; k++) out2 += l.cls[k] === Cls.Comment ? " " : l.text[k];
  return out2.trim();
}
var BRACKETS, CODE_MODE, BLOCK_MODE;
var init_grid = __esm({
  "src/grid/grid.ts"() {
    "use strict";
    init_classes();
    BRACKETS = /* @__PURE__ */ new Set(["(", ")", "[", "]", "{", "}"]);
    CODE_MODE = { kind: "code" };
    BLOCK_MODE = { kind: "block" };
  }
});

// src/features/alignment.ts
function paddedMarks(l) {
  const cols = /* @__PURE__ */ new Set();
  for (let k = l.indent + 2; k < l.text.length; k++) {
    const ch = l.text[k];
    if ((ch === "=" || ch === ":") && l.cls[k] === Cls.Symbol && l.text[k - 1] === " " && l.text[k - 2] === " ") cols.add(k);
  }
  return cols;
}
function alignment({ lines }) {
  let pairs = 0;
  let aligned = 0;
  for (let k = 1; k < lines.length; k++) {
    const a = lines[k - 1];
    const b = lines[k];
    if (!isStructural(a) || !isStructural(b) || a.indent !== b.indent) continue;
    pairs++;
    const ma = paddedMarks(a);
    if (ma.size === 0) continue;
    for (const col of paddedMarks(b)) {
      if (ma.has(col)) {
        aligned++;
        break;
      }
    }
  }
  return { align_share: pairs ? aligned / pairs : 0 };
}
var init_alignment = __esm({
  "src/features/alignment.ts"() {
    "use strict";
    init_classes();
    init_grid();
  }
});

// src/features/context.ts
function quantile(values, q) {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}
function mean(values) {
  return values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;
}
function std(values) {
  if (values.length < 2) return 0;
  const m = mean(values);
  return Math.sqrt(values.reduce((s, v) => s + (v - m) ** 2, 0) / values.length);
}
var init_context = __esm({
  "src/features/context.ts"() {
    "use strict";
  }
});

// src/features/density.ts
function countCell(tally, cls) {
  tally.ink++;
  if (cls === Cls.Symbol || cls === Cls.Bracket) tally.symbols++;
  else if (cls === Cls.String || cls === Cls.Digit) tally.literals++;
  else if (cls === Cls.Comment) tally.comments++;
}
function tallyLine(line, tally) {
  let runs = 0;
  let prev = -1;
  let depth = 0;
  for (let i = 0; i < line.text.length; i++) {
    const cls = line.cls[i];
    if (cls === Cls.Space) {
      prev = -1;
      continue;
    }
    if (cls !== prev) runs++;
    prev = cls;
    countCell(tally, cls);
    if (cls !== Cls.Bracket) continue;
    if ("([{".includes(line.text[i])) tally.nestMax = Math.max(tally.nestMax, ++depth);
    else depth = Math.max(0, depth - 1);
  }
  return runs;
}
function density({ lines }) {
  const tally = { ink: 0, symbols: 0, literals: 0, comments: 0, nestMax: 0 };
  const inks = [];
  const runs = [];
  for (const line of lines) {
    if (line.blank) continue;
    inks.push(line.ink);
    runs.push(tallyLine(line, tally));
  }
  const { ink, symbols, literals, comments } = tally;
  const structural = lines.filter(isStructural);
  const commaEnded = structural.filter((line) => codeText(line).endsWith(",")).length;
  return {
    ink_total: ink,
    ink_p90: quantile(inks, 0.9),
    runs_p90: quantile(runs, 0.9),
    symbol_ratio: ink ? symbols / ink : 0,
    inline_nesting_max: tally.nestMax,
    literal_share: ink - comments > 0 ? literals / (ink - comments) : 0,
    comma_end_share: structural.length ? commaEnded / structural.length : 0
  };
}
var init_density = __esm({
  "src/features/density.ts"() {
    "use strict";
    init_classes();
    init_grid();
    init_context();
  }
});

// src/features/edges.ts
function edges({ lines, viewport }) {
  const lens = lines.filter((l) => !l.blank).map((l) => l.text.length);
  return {
    len_p95: quantile(lens, 0.95),
    len_std: std(lens),
    long_share: lens.length ? lens.filter((n) => n > viewport.cols).length / lens.length : 0,
    overflow_rows: Math.max(0, lines.length - viewport.rows) / viewport.rows
  };
}
var init_edges = __esm({
  "src/features/edges.ts"() {
    "use strict";
    init_context();
  }
});

// src/features/pattern.ts
function signature(l) {
  let out2 = "";
  let k = l.indent;
  while (k < l.text.length) {
    const c = l.cls[k];
    if (c === Cls.Comment) break;
    if (c === Cls.Space || l.text[k] === " ") {
      k++;
      continue;
    }
    let e = k + 1;
    while (e < l.text.length && l.cls[e] === c && l.text[e] !== " ") e++;
    out2 += c === Cls.Word ? "w" : c === Cls.Digit ? "d" : c === Cls.String ? "q" : l.text.slice(k, e);
    k = e;
  }
  return out2;
}
function prefixKey(l) {
  const t = l.text.slice(l.indent);
  const first = /^[\p{L}\d_$]+|^\S/u.exec(t)?.[0] ?? "";
  return `${l.indent}|${first}|${signature(l).slice(first.length > 0 && /[\p{L}\d_$]/u.test(first[0]) ? 1 : first.length, 6)}`;
}
function pattern({ lines }) {
  const rows = lines.filter(isStructural);
  const n = rows.length;
  if (n < 2) return { repeat_share: 0, prefix_share: 0, shape_entropy: 0 };
  const sigs = rows.map(signature);
  const pre = rows.map(prefixKey);
  let rep = 0;
  let prefix = 0;
  for (let i = 0; i < n; i++) {
    const same = (j) => j >= 0 && j < n && rows[j].indent === rows[i].indent && sigs[j] === sigs[i];
    if (same(i - 1) || same(i + 1)) rep++;
    if (i > 0 && pre[i - 1] === pre[i] || i + 1 < n && pre[i + 1] === pre[i]) prefix++;
  }
  const counts = /* @__PURE__ */ new Map();
  for (const s of sigs) counts.set(s, (counts.get(s) ?? 0) + 1);
  let h = 0;
  for (const c of counts.values()) h -= c / n * Math.log2(c / n);
  return { repeat_share: rep / n, prefix_share: prefix / n, shape_entropy: h / Math.log2(n) };
}
var init_pattern = __esm({
  "src/features/pattern.ts"() {
    "use strict";
    init_classes();
    init_grid();
  }
});

// src/features/rhythm.ts
function rhythm({ lines }) {
  const paras = [];
  let run = 0;
  let blanks = 0;
  for (const l of lines) {
    if (l.blank) {
      blanks++;
      if (run > 0) paras.push(run);
      run = 0;
    } else run++;
  }
  if (run > 0) paras.push(run);
  const inked = lines.length - blanks;
  const paraMax = paras.length ? Math.max(...paras) : 0;
  return {
    para_max: paraMax,
    para_p50: quantile(paras, 0.5),
    monolith_share: inked ? paraMax / inked : 0,
    overblank: paras.length >= 4 ? paras.filter((p) => p === 1).length / paras.length : 0,
    blank_ratio: lines.length ? blanks / lines.length : 0
  };
}
var init_rhythm = __esm({
  "src/features/rhythm.ts"() {
    "use strict";
    init_context();
  }
});

// src/features/staircase.ts
function staircase({ lines, baseIndent, indentUnit }) {
  const depths = lines.filter((l) => !l.blank).map((l) => Math.max(0, (l.indent - baseIndent) / indentUnit));
  let steps = 0;
  for (let k = 1; k < depths.length; k++) steps += Math.abs(depths[k] - depths[k - 1]);
  return {
    depth_max: depths.length ? Math.max(...depths) : 0,
    depth_mean: mean(depths),
    jaggedness: depths.length ? steps / depths.length : 0,
    deep_share: depths.length ? depths.filter((d) => d >= 4).length / depths.length : 0
  };
}
var init_staircase = __esm({
  "src/features/staircase.ts"() {
    "use strict";
    init_context();
  }
});

// src/features/waterfall.ts
function leadingOperator(code) {
  if (code.startsWith("...") || code.startsWith("::")) return null;
  for (const op of CHAIN) if (code.startsWith(op)) return "chain";
  for (const op of CASCADE) if (code.startsWith(op)) return "cascade";
  return null;
}
function longestRun(lines, kind) {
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
function inlineTernaryMax(lines) {
  let best = 0;
  for (const l of lines) {
    let n = 0;
    for (let k = 1; k < l.text.length - 1; k++) {
      if (l.text[k] === "?" && l.cls[k] === Cls.Symbol && l.text[k - 1] === " " && l.text[k + 1] === " ") n++;
    }
    best = Math.max(best, n);
  }
  return best;
}
function logicPerLine(lines) {
  let ops = 0;
  let inked = 0;
  for (const l of lines) {
    if (l.blank) continue;
    inked++;
    const t = l.text;
    for (let k = 0; k < t.length - 1; k++) {
      if (l.cls[k] !== Cls.Symbol) continue;
      const two = t.slice(k, k + 2);
      if (two === "&&" || two === "||" || two === "??") {
        ops++;
        k++;
      } else if (t[k] === "?" && t[k - 1] === " " && t[k + 1] === " ") ops++;
    }
  }
  return inked ? ops / inked : 0;
}
function waterfall({ lines }) {
  return {
    cascade_run_max: longestRun(lines, "cascade"),
    chain_run_max: longestRun(lines, "chain"),
    inline_ternary_max: inlineTernaryMax(lines),
    logic_per_line: logicPerLine(lines)
  };
}
var CHAIN, CASCADE;
var init_waterfall = __esm({
  "src/features/waterfall.ts"() {
    "use strict";
    init_classes();
    init_grid();
    CHAIN = ["?->", "?.", "->", "|>", "."];
    CASCADE = ["??", "?", ":", "&&", "||", "|", "&", "+"];
  }
});

// src/features/words.ts
function countName(name, tally) {
  if (!/[\p{L}\d]/u.test(name)) return;
  tally.total++;
  tally.nameLen += name.length;
  tally.vocab.add(name);
  if (name.length <= 2 && !STOP.has(name.toLowerCase())) tally.short++;
  if (name.length > LONG_WORD) tally.long++;
}
function tallyLine2(line, tally) {
  const { text, cls } = line;
  let i = 0;
  while (i < text.length) {
    if (cls[i] !== Cls.Space) tally.ink++;
    if (cls[i] === Cls.Comment) tally.comment++;
    if (cls[i] !== Cls.Word) {
      i++;
      continue;
    }
    let end = i;
    while (end < text.length && cls[end] === Cls.Word) end++;
    tally.ink += end - i - 1;
    countName(text.slice(i, end).replace(/^\$/, ""), tally);
    i = end;
  }
}
function words({ lines }) {
  const tally = { total: 0, short: 0, long: 0, nameLen: 0, vocab: /* @__PURE__ */ new Set(), ink: 0, comment: 0 };
  for (const line of lines) tallyLine2(line, tally);
  const { total, vocab, ink } = tally;
  return {
    short_word_share: total ? tally.short / total : 0,
    long_word_share: total ? tally.long / total : 0,
    comment_share: ink ? tally.comment / ink : 0,
    vocabulary: vocab.size,
    // Herdan's C = log V / log N: how many distinct names per name used, roughly independent of size.
    vocab_richness: total > 1 && vocab.size > 1 ? Math.log(vocab.size) / Math.log(total) : 0,
    name_len_mean: total ? tally.nameLen / total : 0
  };
}
var STOP, LONG_WORD;
var init_words = __esm({
  "src/features/words.ts"() {
    "use strict";
    init_classes();
    STOP = /* @__PURE__ */ new Set([
      "if",
      "in",
      "is",
      "of",
      "to",
      "on",
      "at",
      "as",
      "by",
      "do",
      "or",
      "no",
      "ok",
      "up",
      "id",
      "fn",
      "go",
      "db",
      "io",
      "ui",
      "i",
      "js",
      "ts",
      "gt",
      "lt",
      "eq",
      "ne",
      "px",
      "em"
    ]);
    LONG_WORD = 30;
  }
});

// src/features/index.ts
function computeFeatures(lines, baseIndent, indentUnit, viewport = DEFAULT_VIEWPORT) {
  const ctx = { lines, baseIndent, indentUnit, viewport };
  return {
    lines: lines.length,
    ...rhythm(ctx),
    ...staircase(ctx),
    ...density(ctx),
    ...edges(ctx),
    ...waterfall(ctx),
    ...alignment(ctx),
    ...pattern(ctx),
    ...words(ctx)
  };
}
var FEATURES;
var init_features = __esm({
  "src/features/index.ts"() {
    "use strict";
    init_config();
    init_alignment();
    init_density();
    init_edges();
    init_pattern();
    init_rhythm();
    init_staircase();
    init_waterfall();
    init_words();
    FEATURES = [
      // Size is not part of the shape: it enters as exposure (see score.ts), so it is context here.
      { key: "lines", family: "size", weight: 0, label: "lines in the unit" },
      { key: "ink_total", family: "size", weight: 0, label: "total ink cells" },
      { key: "para_max", family: "rhythm", weight: 1, label: "longest paragraph (lines without a blank)" },
      { key: "para_p50", family: "rhythm", weight: 0.5, label: "median paragraph length" },
      { key: "monolith_share", family: "rhythm", weight: 1, label: "share of lines in the largest paragraph" },
      { key: "overblank", family: "rhythm", weight: 0.5, label: "share of one-line paragraphs (confetti)" },
      { key: "blank_ratio", family: "rhythm", weight: 0, label: "blank lines / lines" },
      // The staircase features overlap; together they weigh about as much as one rhythm feature plus one.
      { key: "depth_max", family: "staircase", weight: 0.5, label: "deepest indent level" },
      { key: "depth_mean", family: "staircase", weight: 1, label: "mean indent level (staircase mass)" },
      { key: "jaggedness", family: "staircase", weight: 0.5, label: "indent steps per line" },
      { key: "deep_share", family: "staircase", weight: 0.5, label: "share of lines at level 4 or deeper" },
      { key: "ink_p90", family: "density", weight: 1, label: "ink per line, p90" },
      { key: "runs_p90", family: "density", weight: 1, label: "glyph-class switches per line, p90" },
      { key: "symbol_ratio", family: "density", weight: 0.5, label: "symbols and brackets / ink" },
      { key: "inline_nesting_max", family: "density", weight: 1, label: "deepest bracket nesting on one line" },
      { key: "literal_share", family: "density", weight: 0, label: "string and digit cells / code ink (data-ness)" },
      { key: "comma_end_share", family: "density", weight: 0, label: "share of lines ending in a comma (list-ness)" },
      { key: "len_p95", family: "edges", weight: 1, label: "line length, p95" },
      { key: "len_std", family: "edges", weight: 0.5, label: "line length spread (ragged edge)" },
      { key: "long_share", family: "edges", weight: 1, label: "share of lines wider than the viewport" },
      { key: "overflow_rows", family: "edges", weight: 0, label: "lines below the viewport / viewport rows" },
      { key: "cascade_run_max", family: "waterfall", weight: 1, label: "longest run of lines led by ? : && || ?? |" },
      { key: "chain_run_max", family: "waterfall", weight: 0.3, label: "longest run of lines led by . -> ?." },
      { key: "inline_ternary_max", family: "waterfall", weight: 1, label: "most ternaries on one line" },
      { key: "logic_per_line", family: "waterfall", weight: 0.5, label: "inline && || ?? ? per line" },
      { key: "align_share", family: "alignment", weight: -0.3, label: "share of line pairs with aligned = or :" },
      // Weight 0 in v1 (the first hand weights); v2 weighs them (weights.ts).
      { key: "repeat_share", family: "pattern", weight: 0, label: "share of lines shaped like a neighbour" },
      { key: "prefix_share", family: "pattern", weight: 0, label: "share of lines starting like a neighbour" },
      { key: "shape_entropy", family: "pattern", weight: 0, label: "randomness of line shapes (0 = one pattern, 1 = all different)" },
      { key: "short_word_share", family: "words", weight: 1, label: "share of 1\u20132 letter names" },
      { key: "long_word_share", family: "words", weight: 0.5, label: "share of names over 30 letters" },
      { key: "comment_share", family: "words", weight: 0, label: "comment cells / ink" },
      { key: "vocabulary", family: "words", weight: 0, label: "distinct names (concepts in play)" },
      { key: "vocab_richness", family: "words", weight: 0.5, label: "distinct names per name used (Herdan's C)" },
      { key: "name_len_mean", family: "words", weight: 0.3, label: "mean name length" }
    ];
  }
});

// src/features/weights.ts
function specsFor(name) {
  const over = WEIGHT_SETS[name];
  if (!over) throw new Error(`unknown weight set "${name}" (have: ${Object.keys(WEIGHT_SETS).join(", ")})`);
  return FEATURES.map((f) => ({ ...f, weight: f.key in over ? over[f.key] : f.weight }));
}
var WEIGHT_SETS, DEFAULT_WEIGHTS;
var init_weights = __esm({
  "src/features/weights.ts"() {
    "use strict";
    init_features();
    WEIGHT_SETS = {
      v1: {},
      v2: {
        jaggedness: 1.5,
        para_max: 1.5,
        para_p50: 1,
        monolith_share: 0.5,
        depth_max: 0.25,
        logic_per_line: 1,
        short_word_share: 1.5,
        long_word_share: -0.3,
        blank_ratio: 0.5,
        align_share: -0.5,
        repeat_share: -1,
        prefix_share: -0.75,
        shape_entropy: 1,
        overflow_rows: 1
      },
      /**
       * A pooled tie-aware fit over several rating sessions (same-repo pairs, λ = 30, prior v2), rescaled to v2's
       * Σ|w|. It looked better when one session was held out but lost to v2 on fresh pairs, so it is kept for
       * reference only.
       */
      v3: {
        para_max: 2.14,
        para_p50: 0.44,
        monolith_share: 0.45,
        overblank: 1.12,
        blank_ratio: 0.69,
        depth_max: 0.44,
        depth_mean: 0.9,
        jaggedness: 0.6,
        deep_share: 0.77,
        ink_p90: 0.42,
        runs_p90: 0.2,
        symbol_ratio: -0.1,
        inline_nesting_max: 0.92,
        len_p95: 0.39,
        len_std: -0.15,
        long_share: 1.43,
        overflow_rows: 0.42,
        cascade_run_max: 0.63,
        chain_run_max: 1.37,
        inline_ternary_max: 1.3,
        logic_per_line: -0.73,
        align_share: -0.24,
        repeat_share: -0.65,
        prefix_share: -2.1,
        shape_entropy: 1.07,
        short_word_share: 1.23,
        long_word_share: 0.02,
        comment_share: 0.14,
        vocab_richness: 1.33,
        name_len_mean: 1.02
      }
    };
    DEFAULT_WEIGHTS = "v2";
  }
});

// src/score/score.ts
function fitNorms(rows, specs) {
  const norms = {};
  for (const { key } of specs) {
    const xs = rows.map((r) => r[key] ?? 0);
    const median3 = quantile(xs, 0.5);
    const dev = xs.map((x2) => Math.abs(x2 - median3));
    let scale = 1.4826 * quantile(dev, 0.5);
    if (scale === 0) scale = 1.2533 * (dev.reduce((a, b) => a + b, 0) / (dev.length || 1));
    norms[key] = { median: median3, scale };
  }
  return norms;
}
function zScores(f, norms) {
  const z = {};
  for (const [key, { median: median3, scale }] of Object.entries(norms)) {
    const v = scale > 0 ? ((f[key] ?? 0) - median3) / scale : 0;
    z[key] = Math.max(-Z_CLIP, Math.min(Z_CLIP, v));
  }
  return z;
}
function exposure(lines) {
  return Math.log2(1 + lines / EXPOSURE_LINES);
}
function score(z, specs, lines) {
  const total = specs.reduce((s, f) => s + Math.abs(f.weight), 0) || 1;
  let shape = 0;
  const drivers = [];
  for (const f of specs) {
    if (f.weight === 0) continue;
    const c = f.weight * (z[f.key] ?? 0) / total;
    shape += c;
    if (c > 0) drivers.push({ key: f.key, contribution: c, z: z[f.key] ?? 0 });
  }
  drivers.sort((a, b) => b.contribution - a.contribution);
  const exp = exposure(lines);
  return { shape, exposure: exp, badness: shape > 0 ? shape * exp : shape, drivers: drivers.slice(0, 6) };
}
function percentiles(values) {
  const order = values.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const out2 = new Array(values.length);
  order.forEach(([, i], rank) => {
    out2[i] = values.length > 1 ? 100 * rank / (values.length - 1) : 50;
  });
  return out2;
}
var Z_CLIP, EXPOSURE_LINES;
var init_score = __esm({
  "src/score/score.ts"() {
    "use strict";
    init_context();
    Z_CLIP = 4;
    EXPOSURE_LINES = 20;
  }
});

// src/model/model.ts
import { existsSync as existsSync2, readFileSync as readFileSync2 } from "node:fs";
import { dirname, join as join2, resolve } from "node:path";
import { fileURLToPath } from "node:url";
function valueAt(sorted, quantile3) {
  return sorted[Math.min(sorted.length - 1, Math.floor(quantile3 * (sorted.length - 1)))] ?? 0;
}
function buildModel(scan2, weightsName, viewport) {
  const badness = scan2.units.map((unit) => unit.badness).sort((left, right) => left - right);
  const at = (quantile3) => valueAt(badness, quantile3);
  const weighted = specsFor(weightsName).filter((spec) => spec.weight !== 0);
  const rootNames = scan2.meta.roots.map((root) => root.split("/").pop() ?? root);
  return {
    version: 2,
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    weightsName,
    weights: Object.fromEntries(weighted.map((spec) => [spec.key, spec.weight])),
    norms: scan2.norms,
    viewport,
    exposureLines: EXPOSURE_LINES,
    quantiles: QS.map((q) => ({ q, badness: Math.round(at(q) * 1e4) / 1e4 })),
    thresholds: { info: at(0.95), warning: at(0.99) },
    source: { roots: rootNames, files: scan2.meta.files, units: scan2.meta.units }
  };
}
function specsOf(m) {
  return FEATURES.map((f) => ({ ...f, weight: m.weights[f.key] ?? 0 }));
}
function percentileOf(m, badness) {
  const qs = m.quantiles;
  if (badness <= qs[0].badness) return 50 * Math.max(0, Math.min(1, badness / (qs[0].badness || 1)));
  for (let i = 1; i < qs.length; i++) {
    if (badness <= qs[i].badness) {
      const t = (badness - qs[i - 1].badness) / (qs[i].badness - qs[i - 1].badness || 1);
      return 100 * (qs[i - 1].q + t * (qs[i].q - qs[i - 1].q));
    }
  }
  return 100 * qs[qs.length - 1].q;
}
function readModelText(file) {
  const embedded = true ? '{"version":2,"createdAt":"2026-12-07T14:15:26.299Z","weightsName":"v2","weights":{"para_max":1.5,"para_p50":1,"monolith_share":0.5,"overblank":0.5,"blank_ratio":0.5,"depth_max":0.25,"depth_mean":1,"jaggedness":1.5,"deep_share":0.5,"ink_p90":1,"runs_p90":1,"symbol_ratio":0.5,"inline_nesting_max":1,"len_p95":1,"len_std":0.5,"long_share":1,"overflow_rows":1,"cascade_run_max":1,"chain_run_max":0.3,"inline_ternary_max":1,"logic_per_line":1,"align_share":-0.5,"repeat_share":-1,"prefix_share":-0.75,"shape_entropy":1,"short_word_share":1.5,"long_word_share":-0.3,"vocab_richness":0.5,"name_len_mean":0.3},"norms":{"lines":{"median":9,"scale":7.412999999999999},"ink_total":{"median":237,"scale":182.35979999999998},"para_max":{"median":7,"scale":4.4478},"para_p50":{"median":6,"scale":2.9652},"monolith_share":{"median":1,"scale":0.21050503384493013},"overblank":{"median":0,"scale":0.02144820760039561},"blank_ratio":{"median":0,"scale":0.055439024857173475},"depth_max":{"median":2,"scale":1.4826},"depth_mean":{"median":1,"scale":0.59304},"jaggedness":{"median":0.5,"scale":0.14825999999999995},"deep_share":{"median":0,"scale":0.06060864599789104},"ink_p90":{"median":52.5,"scale":18.087720000000004},"runs_p90":{"median":11,"scale":4.151280000000006},"symbol_ratio":{"median":0.12987012987012986,"scale":0.04837704545454548},"inline_nesting_max":{"median":2,"scale":1.4826},"literal_share":{"median":0.022598870056497175,"scale":0.03350508474576271},"comma_end_share":{"median":0,"scale":0.14379040251623995},"len_p95":{"median":70.75,"scale":22.60965},"len_std":{"median":23.170706067870142,"scale":8.304395826902487},"long_share":{"median":0,"scale":0.005203048275093825},"overflow_rows":{"median":0,"scale":0.11281780392683066},"cascade_run_max":{"median":0,"scale":0.23087105263157895},"chain_run_max":{"median":0,"scale":0.11257235961838333},"inline_ternary_max":{"median":0,"scale":0.16480282439932262},"logic_per_line":{"median":0,"scale":0.05558992641342329},"align_share":{"median":0,"scale":0.000889875620254007},"repeat_share":{"median":0,"scale":0.12595692883536047},"prefix_share":{"median":0,"scale":0.07262104982287233},"shape_entropy":{"median":0.8982265179691364,"scale":0.1508893644589583},"short_word_share":{"median":0,"scale":0.04242633251072987},"long_word_share":{"median":0,"scale":0.004971836822187877},"comment_share":{"median":0,"scale":0.0646914462117429},"vocabulary":{"median":15,"scale":8.8956},"vocab_richness":{"median":0.8643856189774725,"scale":0.0659999588641314},"name_len_mean":{"median":7.114285714285714,"scale":1.7838266666666682}},"viewport":{"cols":120,"rows":50},"exposureLines":20,"quantiles":[{"q":0.5,"badness":0.0709},{"q":0.75,"badness":0.3061},{"q":0.9,"badness":0.8729},{"q":0.95,"badness":1.5068},{"q":0.98,"badness":2.5617},{"q":0.99,"badness":3.39},{"q":0.995,"badness":4.1574},{"q":0.999,"badness":5.8817}],"thresholds":{"info":1.506799298306617,"warning":3.389973142691441},"source":{"roots":["laravel/framework","composer/composer","nestjs/nest","colinhacks/zod","google-gemini/gemini-cli","sst/opencode","excalidraw/excalidraw","bluesky-social/social-app","shadcn-ui/ui","expressjs/express","jquery/jquery","django/django","psf/requests","pandas-dev/pandas","gohugoio/hugo","junegunn/fzf","BurntSushi/ripgrep","tokio-rs/tokio","spring-projects/spring-framework","google/guava","rails/rails","sinatra/sinatra","ktorio/ktor","JamesNK/Newtonsoft.Json","Alamofire/Alamofire"],"files":23613,"units":119282}}' : void 0;
  if (embedded !== void 0 && file === DEFAULT_MODEL) return embedded;
  return readFileSync2(file, "utf8");
}
function loadModel(file) {
  const m = JSON.parse(readModelText(file));
  if (m.version !== 2) throw new Error(`${file}: expected a model of version 2 (from \`skimlint init\`), got ${m.version}`);
  return m;
}
function findModel(start) {
  let dir = resolve(start);
  for (; ; ) {
    const candidate = join2(dir, ".skimlint", "model.json");
    if (existsSync2(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) return DEFAULT_MODEL;
    dir = parent;
  }
}
var QS, DEFAULT_MODEL;
var init_model = __esm({
  "src/model/model.ts"() {
    "use strict";
    init_features();
    init_weights();
    init_score();
    QS = [0.5, 0.75, 0.9, 0.95, 0.98, 0.99, 0.995, 0.999];
    DEFAULT_MODEL = resolve(dirname(fileURLToPath(import.meta.url)), "../../models/default.json");
  }
});

// src/segment/blocks.ts
function isContinuation(l) {
  const code = codeText(l);
  if (!code) return false;
  if (/^[([{]+$/.test(code)) return true;
  const last = code[code.length - 1];
  return (CLOSING.includes(code[0]) || code[0] === ">") && (OPENING.includes(last) || last === ":");
}
function isCloser(l) {
  const code = codeText(l);
  if (!code) return false;
  if (code.startsWith("</")) return true;
  if (END_WORD.test(code)) return true;
  return CLOSING.includes(code[0]);
}
function extendDeeper(lines, from, to, indent) {
  let last = from;
  for (let k = from; k < to; k++) {
    const l = lines[k];
    if (!isStructural(l)) continue;
    if (l.indent <= indent) break;
    last = k + 1;
  }
  return last;
}
function nextStructural(lines, from, to) {
  for (let k = from; k < to; k++) if (isStructural(lines[k])) return k;
  return -1;
}
function blockExtent(lines, header, to) {
  const indent = lines[header].indent;
  let end = extendDeeper(lines, header + 1, to, indent);
  for (; ; ) {
    const next = nextStructural(lines, end, to);
    if (next === -1 || lines[next].indent !== indent) return end;
    if (!isContinuation(lines[next])) return isCloser(lines[next]) ? next + 1 : end;
    end = extendDeeper(lines, next + 1, to, indent);
  }
}
function trimTrailingBlanks(lines, header, end) {
  let trimmed = end;
  while (trimmed > header + 1 && lines[trimmed - 1].blank) trimmed--;
  return trimmed;
}
function scan(lines, from, to, parentIndent) {
  const blocks = [];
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
function buildBlocks(lines) {
  return scan(lines, 0, lines.length, -1);
}
function blockSize(b) {
  return b.end - b.header;
}
var CLOSING, OPENING, END_WORD;
var init_blocks = __esm({
  "src/segment/blocks.ts"() {
    "use strict";
    init_grid();
    CLOSING = ")]}";
    OPENING = "([{";
    END_WORD = /^(end\w*|fi|done|esac|wend|loop|next)\b[\s;,)\]}]*$/i;
  }
});

// src/segment/indent.ts
function inferIndentUnit(lines) {
  const counts = /* @__PURE__ */ new Map();
  let prev = -1;
  for (const l of lines) {
    if (!isStructural(l)) continue;
    if (prev >= 0) {
      const d = l.indent - prev;
      if (d > 0 && d <= 8) counts.set(d, (counts.get(d) ?? 0) + 1);
    }
    prev = l.indent;
  }
  let best = 4;
  let bestCount = 0;
  for (const [d, c] of [...counts].sort((a, b) => a[0] - b[0])) {
    if (c > bestCount) {
      best = d;
      bestCount = c;
    }
  }
  return best;
}
var init_indent = __esm({
  "src/segment/indent.ts"() {
    "use strict";
    init_grid();
  }
});

// src/segment/units.ts
function isContainerHeader(header) {
  const lead = header.split(/[({=:]/, 1)[0];
  return lead.split(/[^\p{L}\d_$]+/u).slice(0, 6).some((w) => CONTAINER_WORDS.has(w));
}
function select(lines, blocks, opt, out2) {
  for (const b of blocks) {
    if (isContainerHeader(codeText(lines[b.header]))) {
      select(lines, b.children, opt, out2);
      continue;
    }
    if (blockSize(b) >= opt.minLines) out2.push({ start: b.header, end: b.end, indent: b.indent });
  }
}
function segment(lines, opt = DEFAULT_SEGMENT) {
  const blocks = buildBlocks(lines);
  const units = [];
  select(lines, blocks, opt, units);
  return { indentUnit: inferIndentUnit(lines), blocks, units };
}
var DEFAULT_SEGMENT, CONTAINER_WORDS;
var init_units = __esm({
  "src/segment/units.ts"() {
    "use strict";
    init_grid();
    init_blocks();
    init_indent();
    DEFAULT_SEGMENT = { minLines: 4 };
    CONTAINER_WORDS = /* @__PURE__ */ new Set([
      "class",
      "interface",
      "trait",
      "enum",
      "struct",
      "impl",
      "module",
      "namespace",
      "object",
      "extension",
      "protocol",
      "record",
      "mixin",
      "describe",
      "context",
      "suite"
    ]);
  }
});

// src/scan/walk.ts
import { readdirSync, statSync } from "node:fs";
import { extname, join as join3 } from "node:path";
function statOrNull(path) {
  try {
    return statSync(path);
  } catch {
    return null;
  }
}
function isWantedFile(path, walker) {
  if (GENERATED.test(path)) return false;
  if (!walker.opt.templates && TEMPLATE.test(path)) return false;
  return walker.extensions.has(extname(path).slice(1).toLowerCase());
}
function visitDirectory(path, walker) {
  for (const name of readdirSync(path).sort()) {
    if (IGNORED_DIRS.has(name)) continue;
    const child = join3(path, name);
    if (walker.opt.ignore.some((pattern2) => child.includes(pattern2))) continue;
    visit(child, walker);
  }
}
function visit(path, walker) {
  const stats = statOrNull(path);
  if (!stats) return;
  if (stats.isDirectory()) return visitDirectory(path, walker);
  if (!stats.isFile() || stats.size > 1e6) return;
  if (isWantedFile(path, walker)) walker.found.push(path);
}
function walk(root, opt) {
  const extensions = new Set(opt.extensions.map((ext) => ext.replace(/^\./, "").toLowerCase()));
  const walker = { opt, extensions, found: [] };
  visit(root, walker);
  return walker.found;
}
var DEFAULT_EXTENSIONS, IGNORED_DIRS, GENERATED, TEMPLATE;
var init_walk = __esm({
  "src/scan/walk.ts"() {
    "use strict";
    DEFAULT_EXTENSIONS = [
      "php",
      "ts",
      "tsx",
      "js",
      "jsx",
      "mjs",
      "cjs",
      "vue",
      "svelte",
      "py",
      "rb",
      "go",
      "rs",
      "java",
      "kt",
      "kts",
      "scala",
      "cs",
      "swift",
      "c",
      "h",
      "cc",
      "cpp",
      "hpp",
      "m",
      "dart",
      "ex",
      "exs",
      "lua",
      "sh",
      "bash",
      "zsh",
      "sql",
      "pl",
      "r",
      "jl",
      "clj",
      "hs",
      "ml",
      "fs",
      "groovy"
    ];
    IGNORED_DIRS = /* @__PURE__ */ new Set([
      "node_modules",
      "vendor",
      "dist",
      "build",
      "out",
      ".git",
      ".hg",
      ".svn",
      "coverage",
      ".next",
      ".nuxt",
      ".turbo",
      ".cache",
      ".parcel-cache",
      "storage",
      "bower_components",
      "__pycache__",
      ".venv",
      "venv",
      "target",
      ".idea",
      ".vscode",
      "public",
      ".yarn",
      ".pnpm-store",
      "tmp",
      ".corpus"
    ]);
    GENERATED = /(\.min\.|\.d\.ts$|\.generated\.|\.pb\.|\.bundle\.|-lock\.|\.lock$)/;
    TEMPLATE = /\.(blade|twig|njk|hbs|handlebars|mustache|erb|ejs|jinja2?|j2|tpl|liquid)\.[a-z]+$/i;
  }
});

// src/scan/scan.ts
import { readFileSync as readFileSync3, statSync as statSync2 } from "node:fs";
import { basename, extname as extname2, relative, resolve as resolve2 } from "node:path";
function unitKind(f) {
  return (f.comma_end_share ?? 0) + (f.literal_share ?? 0) >= DATA_THRESHOLD ? "data" : "code";
}
function generatedReason(grid) {
  const lens = grid.lines.map((l) => l.text.length);
  if (lens.some((n) => n > 1e3)) return "line over 1000 cells (minified?)";
  return null;
}
function analyzeText(text, opt) {
  if (text.includes("\0")) return { units: [], lines: 0, skipped: "binary" };
  const grid = buildGrid(text);
  const why = generatedReason(grid);
  if (why) return { units: [], lines: grid.lines.length, skipped: why };
  const seg = segment(grid.lines, opt.segment);
  return {
    lines: grid.lines.length,
    units: seg.units.map((u) => ({
      start: u.start,
      end: u.end,
      indent: u.indent,
      indentUnit: seg.indentUnit,
      features: computeFeatures(grid.lines.slice(u.start, u.end), u.indent, seg.indentUnit, opt.viewport)
    }))
  };
}
function scoreText(text, opt) {
  const a = analyzeText(text, opt);
  return {
    ...a,
    units: a.units.map((u) => {
      const s = score(zScores(u.features, opt.norms), opt.specs, u.features.lines);
      return { ...u, kind: unitKind(u.features), shape: s.shape, exposure: s.exposure, badness: s.badness, drivers: s.drivers };
    })
  };
}
function rawUnit(file, ext, unit) {
  return {
    id: `${file.root}/${file.path}:${unit.start + 1}-${unit.end}`,
    root: file.root,
    path: file.path,
    abs: file.abs,
    ext,
    startLine: unit.start + 1,
    endLine: unit.end,
    indentUnit: unit.indentUnit,
    baseIndent: unit.indent,
    features: unit.features
  };
}
function collectFile(collection, file, opt) {
  const label = `${file.root}/${file.path}`;
  let text;
  try {
    text = readFileSync3(file.abs, "utf8");
  } catch (error) {
    collection.skipped.push({ path: label, reason: String(error) });
    return;
  }
  const analyzed = analyzeText(text, opt);
  if (analyzed.skipped) {
    collection.skipped.push({ path: label, reason: analyzed.skipped });
    return;
  }
  const ext = extname2(file.abs).slice(1).toLowerCase();
  const info = { root: file.root, path: file.path, ext, lines: analyzed.lines, unitIdx: [] };
  for (const unit of analyzed.units) {
    info.unitIdx.push(collection.units.length);
    collection.units.push(rawUnit(file, ext, unit));
  }
  collection.files.push(info);
}
function collect(roots, opt) {
  const collection = { units: [], files: [], skipped: [] };
  for (const root of roots) {
    const isDir = statSync2(root).isDirectory();
    const label = basename(root);
    const list = isDir ? walk(root, opt) : [root];
    for (const abs of list) {
      const path = isDir ? relative(root, abs) : basename(abs);
      collectFile(collection, { abs, root: label, path }, opt);
    }
  }
  return collection;
}
function unscored(unit) {
  const kind = unitKind(unit.features);
  return { ...unit, kind, z: {}, shape: 0, exposure: 0, badness: 0, drivers: [], percentile: 0 };
}
function scoreUnits(all, code, norms, specs) {
  for (const unit of all) {
    unit.z = zScores(unit.features, norms);
    const scored = score(unit.z, specs, unit.features.lines);
    unit.shape = scored.shape;
    unit.exposure = scored.exposure;
    unit.badness = scored.badness;
    unit.drivers = scored.drivers;
  }
  percentiles(code.map((unit) => unit.badness)).forEach((percentile, i) => code[i].percentile = percentile);
}
function fileRow(file, all) {
  const units = file.unitIdx.map((index) => all[index]).filter((unit) => unit.kind === "code");
  const worst2 = units.reduce((best, unit) => unit.badness > best.badness ? unit : best);
  return {
    root: file.root,
    path: file.path,
    ext: file.ext,
    lines: file.lines,
    units: units.length,
    badness: units.reduce((sum, unit) => sum + Math.max(0, unit.badness), 0),
    worstUnit: worst2.id,
    percentile: 0
  };
}
function rankFiles(files, all) {
  const rows = files.filter((file) => file.unitIdx.some((index) => all[index].kind === "code")).map((file) => fileRow(file, all));
  percentiles(rows.map((row) => row.badness)).forEach((percentile, i) => rows[i].percentile = percentile);
  return rows.sort((left, right) => right.badness - left.badness);
}
function scanPaths(paths, opt = DEFAULT_SCAN) {
  const startedAt = Date.now();
  const roots = paths.map((path) => resolve2(path));
  const collection = collect(roots, opt);
  const all = collection.units.map(unscored);
  const code = all.filter((unit) => unit.kind === "code");
  const norms = opt.norms ?? fitNorms(code.map((unit) => unit.features), FEATURES);
  scoreUnits(all, code, norms, opt.specs ?? FEATURES);
  const files = rankFiles(collection.files, all);
  code.sort((left, right) => right.badness - left.badness);
  const data = all.filter((unit) => unit.kind === "data");
  data.sort((left, right) => right.features.lines - left.features.lines);
  return {
    meta: {
      roots,
      files: collection.files.length,
      skipped: collection.skipped,
      units: code.length,
      dataUnits: data.length,
      millis: Date.now() - startedAt,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    },
    norms,
    units: code,
    data,
    files
  };
}
var DATA_THRESHOLD, DEFAULT_SCAN;
var init_scan = __esm({
  "src/scan/scan.ts"() {
    "use strict";
    init_features();
    init_config();
    init_grid();
    init_score();
    init_units();
    init_walk();
    DATA_THRESHOLD = 0.9;
    DEFAULT_SCAN = { extensions: DEFAULT_EXTENSIONS, ignore: [], templates: false, segment: DEFAULT_SEGMENT, viewport: DEFAULT_VIEWPORT };
  }
});

// src/calibrate/fit.ts
function priorWeights() {
  const total = FEATURES.reduce((s, f) => s + Math.abs(f.weight), 0) || 1;
  return FIT_KEYS.map((k) => (FEATURES.find((f) => f.key === k).weight ?? 0) / total);
}
function latestChoices(ratings) {
  const out2 = /* @__PURE__ */ new Map();
  for (const r of ratings) {
    if (r.choice === "undo") out2.delete(r.item);
    else out2.set(r.item, r);
  }
  return out2;
}
function x(session, unitId2) {
  const u = session.units[unitId2];
  return FIT_KEYS.map((k) => (u.z[k] ?? 0) * u.exposure);
}
function ties(session, ratings) {
  const latest = latestChoices(ratings);
  return session.items.filter((it) => latest.get(it.id)?.choice === "same").map((it) => {
    const xa = x(session, it.a);
    return x(session, it.b).map((v, i) => v - xa[i]);
  });
}
function comparisons(session, ratings) {
  const latest = latestChoices(ratings);
  const out2 = [];
  for (const item of session.items) {
    const c = latest.get(item.id)?.choice;
    if (c !== "a" && c !== "b") continue;
    const [better, worse] = c === "a" ? [item.a, item.b] : [item.b, item.a];
    const xb = x(session, better);
    const xw = x(session, worse);
    out2.push({ item, d: xw.map((v, i) => v - xb[i]) });
  }
  return out2;
}
function priorDistance(weights, prior) {
  return weights.reduce((sum, value, i) => sum + (value - prior[i]) ** 2, 0);
}
function priorGradient(weights, prior, lambda) {
  return weights.map((value, i) => 2 * lambda * (value - prior[i]));
}
function logisticLoss(problem, weights) {
  const misfit = problem.decisive.reduce((sum, pair) => sum + softplus(dot(weights, pair.d)), 0);
  return misfit + problem.lambda * priorDistance(weights, problem.prior);
}
function logisticGradient(problem, weights) {
  const gradient = priorGradient(weights, problem.prior, problem.lambda);
  for (const pair of problem.decisive) {
    const pull = 1 / (1 + Math.exp(dot(weights, pair.d)));
    for (let i = 0; i < gradient.length; i++) gradient[i] -= pull * pair.d[i];
  }
  return gradient;
}
function fitWeights(decisive2, prior, lambda, iters = 4e3) {
  const problem = { decisive: decisive2, prior, lambda };
  let weights = [...prior];
  let step = 0.05;
  let currentLoss = logisticLoss(problem, weights);
  for (let iteration = 0; iteration < iters && step > 1e-9; iteration++) {
    const gradient = logisticGradient(problem, weights);
    const next = weights.map((value, i) => value - step * gradient[i]);
    const nextLoss = logisticLoss(problem, next);
    const improved = nextLoss <= currentLoss;
    if (improved) {
      weights = next;
      currentLoss = nextLoss;
      step *= 1.1;
    } else step /= 2;
  }
  return weights;
}
function outcomeTerms(margin, logNu, outcome) {
  const nu = Math.exp(logNu);
  const asRated = Math.exp(Math.min(30, margin / 2));
  const opposite = Math.exp(Math.min(30, -margin / 2));
  const total = asRated + opposite + nu;
  const isWin = outcome === "win";
  return {
    loss: Math.log(total) - (isWin ? margin / 2 : logNu),
    marginGradient: (asRated - opposite) / (2 * total) - (isWin ? 0.5 : 0),
    tieGradient: nu / total - (isWin ? 0 : 1)
  };
}
function davidsonTerms(problem, tieDiffs, weights, logNu) {
  const terms = {
    loss: problem.lambda * priorDistance(weights, problem.prior),
    gradient: priorGradient(weights, problem.prior, problem.lambda),
    tieGradient: 0
  };
  const add = (diff, outcome) => {
    const part = outcomeTerms(dot(weights, diff), logNu, outcome);
    terms.loss += part.loss;
    for (let i = 0; i < terms.gradient.length; i++) terms.gradient[i] += part.marginGradient * diff[i];
    terms.tieGradient += part.tieGradient;
  };
  for (const pair of problem.decisive) add(pair.d, "win");
  for (const diff of tieDiffs) add(diff, "tie");
  return terms;
}
function fitWeightsTies(decisive2, tieDiffs, prior, lambda, iters = 4e3) {
  if (tieDiffs.length === 0) return fitWeights(decisive2, prior, lambda, iters);
  const problem = { decisive: decisive2, prior, lambda };
  let weights = [...prior];
  let logNu = 0;
  let step = 0.05;
  let current = davidsonTerms(problem, tieDiffs, weights, logNu);
  for (let iteration = 0; iteration < iters && step > 1e-9; iteration++) {
    const nextWeights = weights.map((value, i) => value - step * current.gradient[i]);
    const nextLogNu = logNu - step * current.tieGradient;
    const next = davidsonTerms(problem, tieDiffs, nextWeights, nextLogNu);
    const improved = next.loss <= current.loss;
    if (improved) {
      weights = nextWeights;
      logNu = nextLogNu;
      current = next;
      step *= 1.1;
    } else step /= 2;
  }
  return weights;
}
function accuracy(w, cs) {
  if (cs.length === 0) return 0;
  return cs.filter((c) => dot(w, c.d) > 0).length / cs.length;
}
function crossValidate(cs, w0, lambda, k = 5, tieDiffs = []) {
  if (cs.length < k * 2) return accuracy(fitWeightsTies(cs, tieDiffs, w0, lambda), cs);
  let hit = 0;
  for (let f = 0; f < k; f++) {
    const train2 = cs.filter((_, i) => i % k !== f);
    const test = cs.filter((_, i) => i % k === f);
    const w = fitWeightsTies(train2, tieDiffs, w0, lambda);
    hit += test.filter((c) => dot(w, c.d) > 0).length;
  }
  return hit / cs.length;
}
function repeatAgreement(session, ratings, kind) {
  const latest = latestChoices(ratings);
  const flip = (c) => c === "a" ? "b" : c === "b" ? "a" : c;
  let pairs = 0;
  let agree = 0;
  for (const it of session.items) {
    if (it.repeatKind !== kind || !it.repeatOf) continue;
    const orig = latest.get(it.repeatOf)?.choice;
    const rep = latest.get(it.id)?.choice;
    if (!orig || !rep || orig === "skip" || rep === "skip") continue;
    pairs++;
    if (flip(rep) === orig) agree++;
  }
  return { pairs, agree };
}
function bestLambda(results) {
  return results.reduce((best, next) => {
    const strongerPriorTie = next.cv === best.cv && next.lambda > best.lambda;
    return next.cv > best.cv || strongerPriorTie ? next : best;
  });
}
function agreementByView(decisive2, weights, prior, latest) {
  const byView = {};
  const missTags = {};
  for (const pair of decisive2) {
    const view = byView[pair.item.view] ??= { n: 0, fitted: 0, prior: 0 };
    view.n++;
    if (dot(weights, pair.d) > 0) view.fitted++;
    else for (const tag of latest.get(pair.item.id)?.tags ?? []) missTags[tag] = (missTags[tag] ?? 0) + 1;
    if (dot(prior, pair.d) > 0) view.prior++;
  }
  return { byView, missTags };
}
function fitSession(session, ratings) {
  const decisive2 = comparisons(session, ratings);
  const tieDiffs = ties(session, ratings);
  const prior = priorWeights();
  const lambdas = LAMBDAS.map((lambda) => ({ lambda, cv: crossValidate(decisive2, prior, lambda, 5, tieDiffs) }));
  const best = bestLambda(lambdas);
  const weights = fitWeightsTies(decisive2, tieDiffs, prior, best.lambda);
  const { byView, missTags } = agreementByView(decisive2, weights, prior, latestChoices(ratings));
  const model = {
    version: 1,
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    exposureLines: EXPOSURE_LINES,
    weights: Object.fromEntries(FIT_KEYS.map((key, i) => [key, Math.round(weights[i] * 1e5) / 1e5])),
    norms: session.norms,
    fit: {
      comparisons: decisive2.length,
      ties: tieDiffs.length,
      lambda: best.lambda,
      cvAccuracy: best.cv,
      priorAccuracy: accuracy(prior, decisive2),
      trainAccuracy: accuracy(weights, decisive2),
      selfConsistency: repeatAgreement(session, ratings, "same-view"),
      crossView: repeatAgreement(session, ratings, "cross-view")
    }
  };
  return {
    model,
    table: FIT_KEYS.map((key, i) => ({ key, prior: prior[i], fitted: weights[i] })),
    byView,
    missTags,
    lambdas
  };
}
var FIT_KEYS, dot, softplus, LAMBDAS;
var init_fit = __esm({
  "src/calibrate/fit.ts"() {
    "use strict";
    init_features();
    init_score();
    FIT_KEYS = FEATURES.filter(
      (f) => f.family !== "size" && !["literal_share", "comma_end_share", "vocabulary"].includes(f.key)
    ).map((f) => f.key);
    dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
    softplus = (t) => t > 30 ? 0 : t < -30 ? -t : Math.log1p(Math.exp(-t));
    LAMBDAS = [0.03, 0.1, 0.3, 1, 3, 10];
  }
});

// src/calibrate/sample.ts
import { readFileSync as readFileSync6 } from "node:fs";
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 1831565813 >>> 0;
    let t = a;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function langGroup(ext) {
  if (["ts", "js", "mjs", "cjs"].includes(ext)) return "script";
  if (["tsx", "jsx", "vue", "svelte"].includes(ext)) return "markup-script";
  return ext;
}
function snap(u, text) {
  return {
    id: u.id,
    root: u.root,
    path: u.path,
    ext: u.ext,
    startLine: u.startLine,
    endLine: u.endLine,
    text,
    features: u.features,
    z: u.z,
    shape: u.shape,
    exposure: u.exposure,
    badness: u.badness,
    percentile: u.percentile
  };
}
function randomPick(random, list) {
  return list[Math.floor(random() * list.length)];
}
function shuffleInPlace(random, list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
}
function randomOrder(random, first, second) {
  return random() < 0.5 ? [first, second] : [second, first];
}
function groupByRoot(units) {
  const byRoot = /* @__PURE__ */ new Map();
  for (const unit of units) {
    if (!byRoot.has(unit.root)) byRoot.set(unit.root, []);
    byRoot.get(unit.root).push(unit);
  }
  return byRoot;
}
function mirroredRepeat(item, suffix, repeatKind) {
  return { ...item, id: `${item.id}${suffix}`, a: item.b, b: item.a, repeatOf: item.id, repeatKind };
}
function snapshotUnits(chosen) {
  const fileLines = /* @__PURE__ */ new Map();
  const units = {};
  for (const unit of chosen) {
    if (!fileLines.has(unit.abs)) {
      const grid = buildGrid(readFileSync6(unit.abs, "utf8"));
      fileLines.set(unit.abs, grid.lines.map((line) => line.text));
    }
    const text = fileLines.get(unit.abs).slice(unit.startLine - 1, unit.endLine).join("\n");
    units[unit.id] = snap(unit, text);
  }
  return units;
}
function pickView(random) {
  const roll = random();
  if (roll < 0.5) return "normal";
  if (roll < 0.8) return "squint";
  return "blur";
}
function sizeBucket(lines) {
  if (lines <= 20) return 0;
  if (lines <= 60) return 1;
  return 2;
}
function planPair(random, opt) {
  const kind = !opt.sameRepo && random() < 0.2 ? "cross-lang" : "same-lang";
  const gap = random() < 0.4 ? "wide" : "narrow";
  const size = random() < 0.25 ? "free" : "matched";
  return { kind, gap, size };
}
function fitsPlan(ctx, first, candidate, plan, strict) {
  const sameUnit = candidate.id === first.id || candidate.abs === first.abs;
  if (sameUnit || !ctx.usage.isFree(candidate)) return false;
  if (ctx.opt.sameRepo && candidate.root !== first.root) return false;
  if (!strict) return true;
  const sameLang = langGroup(candidate.ext) === langGroup(first.ext);
  const wantsSameLang = plan.kind !== "cross-lang";
  if (sameLang !== wantsSameLang) return false;
  const ratio = candidate.features.lines / first.features.lines;
  const sizeMismatch = ratio < 0.6 || ratio > 1.6;
  if (plan.size === "matched" && sizeMismatch) return false;
  const percentileGap = Math.abs(candidate.percentile - first.percentile);
  if (plan.gap === "wide" && percentileGap < 40) return false;
  if (plan.gap === "narrow" && percentileGap > 15) return false;
  return true;
}
function findPartner(ctx, first, plan) {
  for (let attempt = 0; attempt < 400; attempt++) {
    const candidate = randomPick(ctx.random, ctx.pool);
    if (fitsPlan(ctx, first, candidate, plan, attempt < 300)) return candidate;
  }
  return void 0;
}
function tryBasePair(ctx, id) {
  const { random } = ctx;
  const bucket = [0, 1, 1, 2, 2][Math.floor(random() * 5)];
  const rootUnits = ctx.byRoot.get(randomPick(random, ctx.roots));
  const candidates = rootUnits.filter((unit) => sizeBucket(unit.features.lines) === bucket && ctx.usage.isFree(unit));
  if (candidates.length === 0) return void 0;
  const first = randomPick(random, candidates);
  const plan = planPair(random, ctx.opt);
  const partner = findPartner(ctx, first, plan);
  if (!partner) return void 0;
  ctx.usage.record(first, partner);
  const [left, right] = randomOrder(random, first, partner);
  return { id, a: left.id, b: right.id, view: pickView(random), ...plan };
}
function sampleBasePairs(ctx) {
  const items = [];
  const maxAttempts = ctx.opt.pairs * 100;
  for (let attempts = 1; items.length < ctx.opt.pairs && attempts <= maxAttempts; attempts++) {
    const item = tryBasePair(ctx, `p${items.length + 1}`);
    if (item) items.push(item);
  }
  return items;
}
function otherView(random, view) {
  if (view !== "normal") return "normal";
  return random() < 0.6 ? "squint" : "blur";
}
function buildRepeats(random, bases, opt) {
  const shuffled2 = [...bases].sort(() => random() - 0.5);
  const sameView = shuffled2.slice(0, opt.sameViewRepeats);
  const crossView = shuffled2.slice(opt.sameViewRepeats, opt.sameViewRepeats + opt.crossViewRepeats);
  const repeats = sameView.map((item) => mirroredRepeat(item, "r", "same-view"));
  for (const item of crossView) {
    const view = otherView(random, item.view);
    repeats.push({ ...mirroredRepeat(item, "x", "cross-view"), view });
  }
  return repeats;
}
function insertRepeats(random, items, repeats) {
  for (const repeat of repeats) {
    const original = items.findIndex((item) => item.id === repeat.repeatOf);
    const earliest = Math.max(original + 20, Math.floor(items.length / 2));
    const spread = Math.max(1, items.length - earliest + 1);
    const at = Math.min(items.length, earliest + Math.floor(random() * spread));
    items.splice(at, 0, repeat);
  }
}
function sampleSession(scan2, opt = DEFAULT_SAMPLE) {
  const random = rng(opt.seed);
  const pool = scan2.units.filter((unit) => {
    const lines = unit.features.lines;
    return lines >= opt.minLines && lines <= opt.maxLines && !opt.exclude.test(unit.path);
  });
  const byRoot = groupByRoot(pool);
  const usage = new UnitUsage();
  const items = sampleBasePairs({ random, opt, pool, byRoot, roots: [...byRoot.keys()], usage });
  shuffleInPlace(random, items);
  insertRepeats(random, items, buildRepeats(random, items, opt));
  return {
    version: 1,
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    seed: opt.seed,
    roots: scan2.meta.roots,
    norms: scan2.norms,
    units: snapshotUnits(usage.chosen),
    items
  };
}
var DEFAULT_SAMPLE, UnitUsage;
var init_sample = __esm({
  "src/calibrate/sample.ts"() {
    "use strict";
    init_grid();
    DEFAULT_SAMPLE = {
      pairs: 80,
      sameViewRepeats: 8,
      crossViewRepeats: 8,
      minLines: 6,
      maxLines: 250,
      exclude: /(^|\/)(tests?|__tests__|spec|specs|mocks?|__mocks__|stories|fixtures?|e2e|cypress)(\/|$)|\.(test|spec|stories|mock)\.\w+$/i,
      seed: 1,
      sameRepo: true
    };
    UnitUsage = class {
      counts = /* @__PURE__ */ new Map();
      chosen = [];
      isFree(unit) {
        return (this.counts.get(unit.id) ?? 0) < 2;
      }
      record(...units) {
        for (const unit of units) {
          this.counts.set(unit.id, (this.counts.get(unit.id) ?? 0) + 1);
          if (!this.chosen.includes(unit)) this.chosen.push(unit);
        }
      }
    };
  }
});

// src/calibrate/session.ts
import { existsSync as existsSync4, readFileSync as readFileSync8 } from "node:fs";
import { join as join5 } from "node:path";
function sessionPaths(dir) {
  return { session: join5(dir, "session.json"), ratings: join5(dir, "ratings.jsonl") };
}
function readRatings(file) {
  if (!existsSync4(file)) return [];
  return readFileSync8(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
}
var init_session = __esm({
  "src/calibrate/session.ts"() {
    "use strict";
  }
});

// src/highlight/theme.ts
var IDE_BG, IDE_FG, KEYWORD, STRING, NUMBER, COMMENT, DOC, FUNC, MEMBER, TAG, DECORATOR, jetbrainsDark;
var init_theme = __esm({
  "src/highlight/theme.ts"() {
    "use strict";
    IDE_BG = "#1E1F22";
    IDE_FG = "#BCBEC4";
    KEYWORD = "#CF8E6D";
    STRING = "#6AAB73";
    NUMBER = "#2AACB8";
    COMMENT = "#7A7E85";
    DOC = "#5F826B";
    FUNC = "#56A8F5";
    MEMBER = "#C77DBB";
    TAG = "#D5B778";
    DECORATOR = "#B3AE60";
    jetbrainsDark = {
      name: "jetbrains-dark",
      type: "dark",
      colors: { "editor.background": IDE_BG, "editor.foreground": IDE_FG },
      settings: [
        { settings: { foreground: IDE_FG } },
        { scope: ["comment", "punctuation.definition.comment"], settings: { foreground: COMMENT, fontStyle: "italic" } },
        { scope: ["comment.block.documentation", "comment.block.documentation punctuation"], settings: { foreground: DOC, fontStyle: "italic" } },
        { scope: ["string", "punctuation.definition.string", "string.template"], settings: { foreground: STRING } },
        { scope: ["constant.character.escape"], settings: { foreground: KEYWORD } },
        { scope: ["constant.numeric"], settings: { foreground: NUMBER } },
        {
          scope: [
            "keyword",
            "storage",
            "storage.type",
            "storage.modifier",
            "keyword.control",
            "keyword.other",
            "constant.language",
            "support.type.primitive",
            "support.type.builtin",
            "variable.language",
            "support.function.construct",
            "keyword.operator.new",
            "keyword.operator.expression",
            "keyword.operator.logical.python",
            "entity.name.type.class.php.builtin"
          ],
          settings: { foreground: KEYWORD }
        },
        { scope: ["keyword.operator", "punctuation"], settings: { foreground: IDE_FG } },
        { scope: ["punctuation.definition.template-expression"], settings: { foreground: KEYWORD } },
        { scope: ["variable.other.php", "variable.other.global.php", "punctuation.definition.variable.php", "variable.parameter.php"], settings: { foreground: MEMBER } },
        { scope: ["variable.other.property", "variable.other.object.property", "support.variable.property", "meta.property-name", "variable.other.member", "meta.object-literal.key"], settings: { foreground: MEMBER } },
        { scope: ["constant.other", "variable.other.constant", "constant.other.class.php", "variable.other.enummember"], settings: { foreground: MEMBER, fontStyle: "italic" } },
        { scope: ["entity.name.function", "support.function", "meta.function-call entity.name.function", "entity.name.function.member"], settings: { foreground: FUNC } },
        { scope: ["support.function.construct.php", "support.function.isset"], settings: { foreground: KEYWORD } },
        { scope: ["entity.name.type", "entity.name.class", "support.class", "entity.other.inherited-class", "support.type"], settings: { foreground: IDE_FG } },
        { scope: ["entity.name.tag", "support.class.component"], settings: { foreground: TAG } },
        { scope: ["entity.other.attribute-name"], settings: { foreground: IDE_FG } },
        { scope: ["meta.decorator", "entity.name.function.decorator", "punctuation.decorator", "storage.type.annotation", "meta.attribute.php"], settings: { foreground: DECORATOR } }
      ]
    };
  }
});

// src/highlight/highlight.ts
async function createJetbrainsHighlighter() {
  const { createHighlighter } = await import("shiki");
  return createHighlighter({ themes: [jetbrainsDark], langs: [] });
}
async function get(lang) {
  highlighter ??= createJetbrainsHighlighter();
  const h = await highlighter;
  if (!loaded.has(lang)) {
    await h.loadLanguage(lang);
    loaded.add(lang);
  }
  return h;
}
async function tokenize(text, ext) {
  const lang = LANGS[ext];
  const lines = text.split("\n");
  if (!lang) return lines.map(plainRow);
  const { before, after } = wrapperFor(lang, lines[0] ?? "");
  const source = [...before, ...lines, ...after].join("\n");
  const highlighter2 = await get(lang);
  const rows = highlighter2.codeToTokensBase(source, { lang, theme: "jetbrains-dark" });
  const unitRows = rows.slice(before.length, before.length + lines.length);
  return unitRows.map((row) => row.map(toTok));
}
function wrapperFor(lang, firstLine) {
  const before = [];
  const after = [];
  if (lang === "php") before.push("<?php");
  const indented = /^\s+\S/.test(firstLine);
  if (indented && CLASS_LANGS.includes(lang)) {
    before.push("class __Wrap__ {");
    after.push("}");
  }
  return { before, after };
}
function toTok(token) {
  const italic = Boolean((token.fontStyle ?? 0) & 1);
  return { text: token.content, color: token.color ?? IDE_FG, italic };
}
function tokensHtml(rows) {
  return rows.map(
    (row, i) => `<span class="ln">${i + 1}</span>` + row.map((t) => `<span style="color:${t.color}${t.italic ? ";font-style:italic" : ""}">${esc2(t.text)}</span>`).join("")
  ).join("\n");
}
function tokensThumbnail(rows, cellW = 7.22, cellH = 18, barRatio = 0.5) {
  const barHeight = cellH * barRatio;
  const barOffset = (cellH - barHeight) / 2;
  const pathsByColor = /* @__PURE__ */ new Map();
  let widest = 0;
  rows.forEach((row, rowIndex) => {
    const top = rowIndex * cellH + barOffset;
    for (const word2 of inkWords(row)) {
      const path = barPath(word2.column * cellW, top, word2.length * cellW, barHeight);
      if (!pathsByColor.has(word2.color)) pathsByColor.set(word2.color, []);
      pathsByColor.get(word2.color).push(path);
      widest = Math.max(widest, word2.column + word2.length);
    }
  });
  const width = Math.ceil(Math.max(40, widest) * cellW);
  const height = Math.ceil(Math.max(1, rows.length) * cellH);
  const colorPaths = [...pathsByColor];
  const body = colorPaths.map(([color, paths]) => `<path fill="${color}" d="${paths.join("")}"/>`).join("");
  const size = `viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"`;
  return `<svg class="thumb" ${size} xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
}
function* inkWords(row) {
  let column = 0;
  for (const token of row) {
    for (const match of token.text.matchAll(/\S+/g)) {
      yield { color: token.color, column: column + (match.index ?? 0), length: match[0].length };
    }
    column += token.text.length;
  }
}
function barPath(left, top, width, height) {
  const roundedWidth = round22(width);
  return `M${round22(left)} ${round22(top)}h${roundedWidth}v${round22(height)}h-${roundedWidth}z`;
}
var LANGS, highlighter, loaded, CLASS_LANGS, plainRow, esc2, round22;
var init_highlight = __esm({
  "src/highlight/highlight.ts"() {
    "use strict";
    init_theme();
    LANGS = {
      php: "php",
      ts: "typescript",
      tsx: "tsx",
      js: "javascript",
      mjs: "javascript",
      cjs: "javascript",
      jsx: "jsx",
      vue: "vue",
      svelte: "svelte",
      py: "python",
      rb: "ruby",
      go: "go",
      rs: "rust",
      java: "java",
      kt: "kotlin",
      kts: "kotlin",
      scala: "scala",
      cs: "csharp",
      swift: "swift",
      c: "c",
      h: "c",
      cc: "cpp",
      cpp: "cpp",
      hpp: "cpp",
      dart: "dart",
      ex: "elixir",
      exs: "elixir",
      lua: "lua",
      sh: "shellscript",
      bash: "shellscript",
      zsh: "shellscript",
      sql: "sql",
      groovy: "groovy"
    };
    highlighter = null;
    loaded = /* @__PURE__ */ new Set();
    CLASS_LANGS = ["php", "typescript", "tsx", "javascript", "jsx"];
    plainRow = (line) => [{ text: line, color: IDE_FG, italic: false }];
    esc2 = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    round22 = (value) => Math.round(value * 100) / 100;
  }
});

// src/calibrate/types.ts
var TAGS;
var init_types = __esm({
  "src/calibrate/types.ts"() {
    "use strict";
    TAGS = ["dense", "deep", "wall", "chain", "names", "blanks", "noise"];
  }
});

// src/calibrate/ui.ts
function ratingPage() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>skimlint rating</title>
<style>
:root {
  --bg: #f7f7f5; --panel: #ffffff; --ink: #1d1d1f; --muted: #6b6b70; --line: #e3e3e0; --accent: #c2410c; --pick: #2563eb;
  --word: #4b5563; --digit: #d97706; --symbol: #7c3aed; --bracket: #0d9488; --string: #16a34a; --comment: #a3a3a3;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --bg: #141416; --panel: #1c1c1f; --ink: #ececee; --muted: #9a9aa2; --line: #2c2c31; --accent: #fb923c; --pick: #60a5fa;
    --word: #b8bcc6; --digit: #fbbf24; --symbol: #a78bfa; --bracket: #2dd4bf; --string: #4ade80; --comment: #5f5f66;
  }
}
* { box-sizing: border-box; }
html, body { height: 100%; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 14px/1.5 ui-sans-serif, system-ui, -apple-system, sans-serif; display: flex; flex-direction: column; }
header { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 20px; padding: 10px 16px; border-bottom: 1px solid var(--line); }
header h1 { font-size: 15px; margin: 0; }
.progress { flex: 1; min-width: 160px; height: 6px; background: var(--line); border-radius: 3px; overflow: hidden; }
.progress > div { height: 100%; background: var(--accent); width: 0; transition: width .2s; }
.count, .view, .help { color: var(--muted); font-size: 13px; }
.view b { color: var(--ink); }
main { flex: 1; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; padding: 12px 16px; min-height: 0; }
@media (max-width: 900px) { main { grid-template-columns: 1fr; } }
.pane { background: var(--panel); border: 2px solid var(--line); border-radius: 10px; display: flex; flex-direction: column; min-height: 0; min-width: 0; transition: border-color .1s; }
.pane.picked { border-color: var(--pick); }
.pane h2 { margin: 0; padding: 6px 12px; font-size: 13px; color: var(--muted); border-bottom: 1px solid var(--line); display: flex; justify-content: space-between; }
.body { flex: 1; overflow: auto; padding: 10px 12px; min-height: 0; background: #1E1F22; color: #BCBEC4; border-radius: 0 0 8px 8px; }
pre.code { margin: 0; font: 12px/1.5 "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace; }
.blur pre.code { filter: blur(2.6px); user-select: none; }
.ln { display: inline-block; width: 4ch; margin-right: 2ch; color: #4B5059; text-align: right; user-select: none; }
.t1 { color: var(--word); } .t2 { color: var(--digit); } .t3 { color: var(--symbol); }
.t4 { color: var(--bracket); } .t5 { color: var(--string); } .t6 { color: var(--comment); font-style: italic; }
.c1 { fill: var(--word); } .c2 { fill: var(--digit); } .c3 { fill: var(--symbol); }
.c4 { fill: var(--bracket); } .c5 { fill: var(--string); } .c6 { fill: var(--comment); }
.thumb { display: block; max-width: none; margin-left: 6ch; }
footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; padding: 10px 16px 14px; border-top: 1px solid var(--line); }
button { font: inherit; color: var(--ink); background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 6px 12px; cursor: pointer; }
button:hover { border-color: var(--muted); }
button.main { font-weight: 600; }
.tags { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; flex-basis: 100%; }
.tag { font-size: 12px; padding: 2px 10px; border-radius: 999px; color: var(--muted); }
.tag.on { color: var(--ink); border-color: var(--accent); background: color-mix(in srgb, var(--accent) 14%, transparent); }
kbd { font: 11px ui-monospace, monospace; border: 1px solid var(--line); border-bottom-width: 2px; border-radius: 4px; padding: 0 4px; color: var(--muted); }
.done { margin: auto; text-align: center; max-width: 520px; padding: 40px 16px; }
.done code { background: var(--panel); border: 1px solid var(--line); border-radius: 6px; padding: 2px 6px; }
</style>
</head>
<body>
<header>
  <h1>Which reads better?</h1>
  <div class="progress"><div id="bar"></div></div>
  <span class="count" id="count"></span>
  <span class="view" id="view"></span>
  <span class="help"><kbd>\u2190</kbd> left <kbd>\u2192</kbd> right <kbd>\u2193</kbd> same <kbd>s</kbd> skip <kbd>u</kbd> undo \xB7 tags <kbd>1</kbd>\u2013<kbd>7</kbd></span>
</header>
<main id="main"></main>
<footer id="footer">
  <button class="main" data-c="a">\u2190 Left reads better</button>
  <button data-c="same">\u2193 About the same</button>
  <button class="main" data-c="b">Right reads better \u2192</button>
  <button data-c="skip">Skip (s)</button>
  <button data-c="undo">Undo (u)</button>
  <div class="tags" id="tags"></div>
</footer>
<script>
const VIEW_TEXT = {
  normal: '<b>normal</b>: code as the IDE shows it',
  squint: '<b>squint</b>: IDE colours, letters gone',
  blur: '<b>blur</b>: code out of focus',
};
let S, queue = [], history = [], cur = null, shownAt = 0, tags = new Set(), busy = false;

const $ = (id) => document.getElementById(id);

async function load() {
  S = await (await fetch('/api/session')).json();
  queue = S.items.filter((it) => !S.done[it.id]);
  $('tags').innerHTML = S.tags.map((t, i) => '<button class="tag" data-t="' + t + '">' + (i + 1) + ' ' + t + '</button>').join('');
  next();
}

function paneHtml(side, unitId, view) {
  const u = S.units[unitId];
  const body = view === 'squint' ? u.thumb : '<pre class="code">' + u.code + '</pre>';
  return '<section class="pane ' + (view === 'blur' ? 'blur' : '') + '" id="pane-' + side + '">' +
    '<h2><span>' + (side === 'a' ? 'Left' : 'Right') + '</span><span>' + u.lines + ' lines</span></h2>' +
    '<div class="body">' + body + '</div></section>';
}

function next() {
  const total = S.items.length;
  const done = total - queue.length;
  $('bar').style.width = (100 * done / total) + '%';
  $('count').textContent = done + ' / ' + total;
  tags.clear();
  document.querySelectorAll('.tag').forEach((b) => b.classList.remove('on'));
  cur = queue.shift() || null;
  if (!cur) {
    $('main').innerHTML = '<div class="done"><h2>Done, thank you.</h2><p>All ' + total + ' pairs are rated. Fit the weights with<br><code>npm run skimlint -- calibrate fit</code></p></div>';
    $('footer').style.display = 'none';
    $('view').textContent = '';
    return;
  }
  $('footer').style.display = '';
  $('view').innerHTML = VIEW_TEXT[cur.view];
  $('main').innerHTML = paneHtml('a', cur.a, cur.view) + paneHtml('b', cur.b, cur.view);
  shownAt = performance.now();
}

async function post(item, choice, extra) {
  await fetch('/api/rate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ item, choice, ...extra }) });
}

async function choose(c) {
  if (busy) return;
  if (c === 'undo') {
    const last = history.pop();
    if (!last) return;
    busy = true;
    await post(last.id, 'undo');
    if (cur) queue.unshift(cur);
    queue.unshift(last);
    busy = false;
    return next();
  }
  if (!cur) return;
  busy = true;
  const pane = c === 'a' || c === 'b' ? $('pane-' + c) : null;
  if (pane) pane.classList.add('picked');
  await post(cur.id, c, { tags: [...tags], ms: Math.round(performance.now() - shownAt) });
  history.push(cur);
  setTimeout(() => { busy = false; next(); }, pane ? 140 : 0);
}

function toggleTag(t) {
  tags.has(t) ? tags.delete(t) : tags.add(t);
  document.querySelectorAll('.tag').forEach((b) => b.classList.toggle('on', tags.has(b.dataset.t)));
}

document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const map = { ArrowLeft: 'a', ArrowRight: 'b', ArrowDown: 'same', s: 'skip', u: 'undo' };
  if (map[e.key]) { e.preventDefault(); return choose(map[e.key]); }
  const n = Number(e.key);
  if (n >= 1 && n <= S.tags.length) toggleTag(S.tags[n - 1]);
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.c) choose(b.dataset.c);
  if (b.dataset.t) toggleTag(b.dataset.t);
});
load();
</script>
</body>
</html>`;
}
var init_ui = __esm({
  "src/calibrate/ui.ts"() {
    "use strict";
  }
});

// src/calibrate/server.ts
var server_exports = {};
__export(server_exports, {
  readRatings: () => readRatings,
  serve: () => serve,
  sessionPaths: () => sessionPaths
});
import { appendFileSync, readFileSync as readFileSync10 } from "node:fs";
import { createServer } from "node:http";
async function renderUnits(session) {
  const out2 = {};
  for (const [id, u] of Object.entries(session.units)) {
    const rows = await tokenize(u.text, u.ext);
    out2[id] = { code: tokensHtml(rows), thumb: tokensThumbnail(rows), lines: rows.length };
  }
  return out2;
}
function sender(res) {
  return (status, type, body) => {
    res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
    res.end(body);
  };
}
function sessionJson(ctx) {
  const latest = latestChoices(readRatings(ctx.ratingsFile));
  const done = Object.fromEntries([...latest].map(([item, rating]) => [item, rating.choice]));
  return JSON.stringify({ items: ctx.items, units: ctx.units, done, tags: TAGS });
}
function isValidRating(ctx, rating) {
  const knownItem = ctx.items.some((item) => item.id === rating.item);
  return knownItem && CHOICES.includes(rating.choice);
}
function storedRating(rating) {
  const tags = rating.tags?.filter((tag) => TAGS.includes(tag));
  return { item: rating.item, choice: rating.choice, tags, ms: rating.ms, at: (/* @__PURE__ */ new Date()).toISOString() };
}
function saveRating(ctx, body, send) {
  try {
    const rating = JSON.parse(body);
    if (!isValidRating(ctx, rating)) return send(400, JSON_TYPE, '{"error":"bad rating"}');
    appendFileSync(ctx.ratingsFile, JSON.stringify(storedRating(rating)) + "\n");
    send(200, JSON_TYPE, '{"ok":true}');
  } catch {
    send(400, JSON_TYPE, '{"error":"bad json"}');
  }
}
function handle(ctx, req, res) {
  const send = sender(res);
  const isGet = req.method === "GET";
  const isPage = req.url === "/" || req.url === "/index.html";
  if (isGet && isPage) return send(200, "text/html; charset=utf-8", ratingPage());
  if (isGet && req.url === "/api/session") return send(200, JSON_TYPE, sessionJson(ctx));
  if (req.method === "POST" && req.url === "/api/rate") {
    let body = "";
    req.on("data", (chunk) => body += chunk);
    req.on("end", () => saveRating(ctx, body, send));
    return;
  }
  send(404, "text/plain", "not found");
}
async function serve(dir, port) {
  const paths = sessionPaths(dir);
  const session = JSON.parse(readFileSync10(paths.session, "utf8"));
  const ctx = {
    ratingsFile: paths.ratings,
    items: session.items.map(({ id, a, b, view }) => ({ id, a, b, view })),
    units: await renderUnits(session)
  };
  const server = createServer((req, res) => handle(ctx, req, res));
  const url = `http://127.0.0.1:${port}/`;
  return new Promise((resolve7) => server.listen(port, "127.0.0.1", () => resolve7(url)));
}
var JSON_TYPE, CHOICES;
var init_server = __esm({
  "src/calibrate/server.ts"() {
    "use strict";
    init_highlight();
    init_types();
    init_fit();
    init_session();
    init_ui();
    JSON_TYPE = "application/json";
    CHOICES = ["a", "b", "same", "skip", "undo"];
  }
});

// src/study/votes.ts
import { createHash } from "node:crypto";
import { existsSync as existsSync5, readdirSync as readdirSync2, readFileSync as readFileSync11, statSync as statSync4 } from "node:fs";
import { basename as basename2, dirname as dirname3, join as join6 } from "node:path";
function textHash(text) {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}
function jsonLines(file) {
  return readFileSync11(file, "utf8").split("\n").map((text, i) => ({ line: i + 1, text: text.replace(/\r$/, "") })).filter((row) => row.text.trim() !== "");
}
function unitErrors(raw) {
  if (!isObject(raw)) return ["not a JSON object"];
  const errors = [];
  for (const key of ["id", "repo", "sha", "path", "ext", "lang", "text", "hash"]) {
    if (typeof raw[key] !== "string") errors.push(`${key} must be a string`);
  }
  if (!isCount(raw.startLine) || !isCount(raw.endLine)) errors.push("startLine and endLine must be whole numbers");
  if (errors.length === 0 && textHash(raw.text) !== raw.hash) errors.push("hash does not match the text");
  return errors;
}
function readCorpus(dir) {
  const unitsDir = join6(dir, "units");
  const units = /* @__PURE__ */ new Map();
  const errors = [];
  if (!existsSync5(unitsDir)) return { units, errors: [`${unitsDir}: no corpus units`] };
  for (const name of readdirSync2(unitsDir).filter((n) => n.endsWith(".jsonl")).sort()) {
    const file = join6(unitsDir, name);
    for (const { line, text } of jsonLines(file)) {
      let raw;
      try {
        raw = JSON.parse(text);
      } catch {
        errors.push(`${file}:${line}: not valid JSON`);
        continue;
      }
      const problems = unitErrors(raw);
      if (problems.length > 0) errors.push(`${file}:${line}: ${problems.join("; ")}`);
      else if (units.has(raw.id)) errors.push(`${file}:${line}: duplicate unit id`);
      else units.set(raw.id, raw);
    }
  }
  readVariants(dir, units, errors);
  return { units, errors };
}
function shapeErrors(raw) {
  const errors = [];
  for (const key of Object.keys(raw)) if (!VOTE_KEYS.has(key)) errors.push(`unknown field "${key}"`);
  if (raw.v !== 1) errors.push("v must be 1");
  if (typeof raw.rater !== "string" || !RATER_ID.test(raw.rater)) errors.push("rater must look like gh-<login> or local-<name>");
  if (typeof raw.a !== "string" || typeof raw.b !== "string") errors.push("a and b must be unit ids");
  if (!CHOICES2.has(raw.choice)) errors.push("choice must be a, b, same or skip");
  if (!KINDS.has(raw.kind)) errors.push("kind must be pair, repeat, check or variant");
  if (raw.view !== void 0 && !["normal", "squint", "blur"].includes(raw.view)) errors.push("view must be normal, squint or blur");
  if (raw.kind === "repeat" ? !isCount(raw.repeatOf) : raw.repeatOf !== void 0) errors.push("repeatOf is required on repeats and only there");
  if (typeof raw.ms !== "number" || !Number.isFinite(raw.ms) || raw.ms < 0) errors.push("ms must be a non-negative number");
  if (raw.servedAt !== void 0 && !isTime(raw.servedAt)) errors.push("servedAt must be an ISO time in UTC");
  if (!isTime(raw.at)) errors.push("at must be an ISO time in UTC");
  if (!isCount(raw.seq)) errors.push("seq must be a whole number");
  if (raw.theme !== void 0 && typeof raw.theme !== "string") errors.push("theme must be a string");
  if (typeof raw.client !== "string" || !raw.client.startsWith("study@")) errors.push("client must look like study@<version>");
  return errors;
}
function unitRefErrors(vote, units) {
  const left = units.get(vote.a);
  const right = units.get(vote.b);
  const errors = [];
  if (!left) errors.push(`unit a is not in the corpus: ${vote.a}`);
  if (!right) errors.push(`unit b is not in the corpus: ${vote.b}`);
  if (vote.a === vote.b) errors.push("a and b are the same unit");
  if (left && right && left.repo !== right.repo) errors.push("a and b come from different repos");
  return errors;
}
function voteErrors(raw, units, raterDir) {
  if (!isObject(raw)) return ["not a JSON object"];
  const errors = shapeErrors(raw);
  if (errors.length > 0) return errors;
  const vote = raw;
  if (vote.rater !== raterDir) errors.push(`rater "${vote.rater}" does not match its directory "${raterDir}"`);
  return errors.concat(unitRefErrors(vote, units));
}
function profileErrors(raw, raterDir) {
  if (!isObject(raw)) return ["not a JSON object"];
  const errors = [];
  const langs = raw.languages;
  const isList = (value) => Array.isArray(value) && value.every((item) => typeof item === "string");
  if (raw.v !== 1) errors.push("v must be 1");
  if (raw.rater !== raterDir) errors.push(`rater "${String(raw.rater)}" does not match its directory "${raterDir}"`);
  if (!isObject(langs) || !isList(langs.daily) || !isList(langs.used) || !isList(langs.never)) errors.push("languages must hold daily, used and never lists");
  if (typeof raw.consent !== "boolean") errors.push("consent must be true or false");
  if (!isTime(raw.at)) errors.push("at must be an ISO time in UTC");
  return errors;
}
function voteFiles(paths) {
  const out2 = [];
  for (const path of paths) {
    if (!statSync4(path).isDirectory()) {
      out2.push(path);
      continue;
    }
    for (const name of readdirSync2(path).sort()) {
      const child = join6(path, name);
      if (statSync4(child).isDirectory()) out2.push(...voteFiles([child]));
      else if (name.endsWith(".jsonl")) out2.push(child);
    }
  }
  return out2;
}
function readVoteFile(file, units, data) {
  const raterDir = basename2(dirname3(file));
  const rater = RATER_ID.test(raterDir) ? raterDir : void 0;
  if (!file.endsWith(".jsonl")) {
    data.errors.push({ rater, message: `${file}: vote files must end in .jsonl` });
    return;
  }
  for (const { line, text } of jsonLines(file)) {
    let raw;
    try {
      raw = JSON.parse(text);
    } catch {
      data.errors.push({ rater, message: `${file}:${line}: not valid JSON` });
      continue;
    }
    const problems = voteErrors(raw, units, raterDir);
    if (problems.length > 0) data.errors.push({ rater, message: `${file}:${line}: ${problems.join("; ")}` });
    else data.votes.push(raw);
  }
}
function readProfile(raterDir, dir, data) {
  const file = join6(dir, "profile.json");
  if (!existsSync5(file)) return;
  try {
    const raw = JSON.parse(readFileSync11(file, "utf8"));
    const problems = profileErrors(raw, raterDir);
    if (problems.length > 0) data.errors.push({ rater: raterDir, message: `${file}: ${problems.join("; ")}` });
    else data.profiles.set(raterDir, raw);
  } catch {
    data.errors.push({ rater: raterDir, message: `${file}: not valid JSON` });
  }
}
function dropDuplicateSeqs(data) {
  const seen = /* @__PURE__ */ new Set();
  data.votes = data.votes.filter((vote) => {
    const key = `${vote.rater}#${vote.seq}`;
    if (!seen.has(key)) {
      seen.add(key);
      return true;
    }
    data.errors.push({ rater: vote.rater, message: `${vote.rater}: seq ${vote.seq} appears more than once` });
    return false;
  });
}
function readVotes(paths, units) {
  const data = { votes: [], profiles: /* @__PURE__ */ new Map(), errors: [] };
  const files = voteFiles(paths);
  for (const file of files) readVoteFile(file, units, data);
  for (const dir of new Set(files.map((file) => dirname3(file)))) readProfile(basename2(dir), dir, data);
  dropDuplicateSeqs(data);
  return data;
}
function unitFeatures(unit, model) {
  const key = `${unit.hash}:${model.viewport.cols}x${model.viewport.rows}`;
  let features = featureCache.get(key);
  if (!features) {
    const lines = buildGrid(unit.text).lines;
    features = computeFeatures(lines, lines[0]?.indent ?? 0, inferIndentUnit(lines), model.viewport);
    featureCache.set(key, features);
  }
  return features;
}
function unitPoint(unit, model) {
  const features = unitFeatures(unit, model);
  const z = zScores(features, model.norms);
  const scored = score(z, specsOf(model), features.lines);
  return { features, z, exposure: scored.exposure, badness: scored.badness };
}
function priorOf(model) {
  const total = Object.values(model.weights).reduce((sum, w) => sum + Math.abs(w), 0) || 1;
  return FIT_KEYS.map((key) => (model.weights[key] ?? 0) / total);
}
function snapOf(unit, model) {
  const point = unitPoint(unit, model);
  return {
    id: unit.id,
    root: unit.repo,
    path: unit.path,
    ext: unit.ext,
    startLine: unit.startLine,
    endLine: unit.endLine,
    text: unit.text,
    features: point.features,
    z: point.z,
    shape: point.exposure > 0 ? point.badness / point.exposure : 0,
    exposure: point.exposure,
    badness: point.badness,
    percentile: 0
  };
}
function itemOf(vote) {
  const item = { id: itemId(vote.rater, vote.seq), a: vote.a, b: vote.b, view: vote.view ?? "normal", kind: "same-lang", gap: "narrow", size: "free" };
  if (vote.kind === "repeat") {
    item.repeatOf = itemId(vote.rater, vote.repeatOf);
    item.repeatKind = "same-view";
  }
  return item;
}
function toSession(votes, units, model) {
  const snaps = {};
  for (const vote of votes) {
    for (const id of [vote.a, vote.b]) snaps[id] ??= snapOf(units.get(id), model);
  }
  const session = { version: 1, createdAt: (/* @__PURE__ */ new Date(0)).toISOString(), seed: 0, roots: [], norms: model.norms, units: snaps, items: votes.map(itemOf) };
  const ratings = votes.map((vote) => ({ item: itemId(vote.rater, vote.seq), choice: vote.choice, ms: vote.ms, at: vote.at }));
  return { session, ratings };
}
function observations(votes, units, model) {
  const { session, ratings } = toSession(votes, units, model);
  return { decisive: comparisons(session, ratings), ties: ties(session, ratings) };
}
function valueAt2(sorted, q) {
  return sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))] ?? 0;
}
function withWeights(base, fitted, units, weightsName) {
  const total = Object.values(base.weights).reduce((sum, w) => sum + Math.abs(w), 0) || 1;
  const kept = Object.entries(base.weights).filter(([key]) => !FIT_KEYS.includes(key));
  const keptTotal = kept.reduce((sum, [, w]) => sum + Math.abs(w), 0);
  const fittedTotal = fitted.reduce((sum, w) => sum + Math.abs(w), 0) || 1;
  const scale = (total - keptTotal) / fittedTotal;
  const weights = Object.fromEntries(kept);
  FIT_KEYS.forEach((key, i) => {
    const value = Math.round(fitted[i] * scale * 1e4) / 1e4;
    if (value !== 0) weights[key] = value;
    else delete weights[key];
  });
  const model = { ...base, createdAt: (/* @__PURE__ */ new Date()).toISOString(), weightsName, weights };
  if (units.length < MIN_UNITS_FOR_QUANTILES) return model;
  const sorted = units.map((unit) => unitPoint(unit, model).badness).sort((a, b) => a - b);
  const points2 = base.quantiles.length > 0 ? base.quantiles.map((q) => q.q) : QUANTILE_POINTS;
  model.quantiles = points2.map((q) => ({ q, badness: Math.round(valueAt2(sorted, q) * 1e4) / 1e4 }));
  model.thresholds = { info: valueAt2(sorted, 0.95), warning: valueAt2(sorted, 0.99) };
  model.source = {
    roots: [...new Set(units.map((unit) => unit.repo))],
    files: new Set(units.map((unit) => `${unit.repo}:${unit.path}`)).size,
    units: units.length
  };
  return model;
}
function corpusPercentiles(units, model) {
  const ranks = percentiles(units.map((unit) => unitPoint(unit, model).badness));
  return new Map(units.map((unit, i) => [unit.id, ranks[i]]));
}
function readVariants(dir, units, errors) {
  const file = join6(dir, "variants.jsonl");
  if (!existsSync5(file)) return;
  for (const { line, text } of jsonLines(file)) {
    let raw;
    try {
      raw = JSON.parse(text);
    } catch {
      errors.push(`${file}:${line}: not valid JSON`);
      continue;
    }
    const problems = unitErrors(raw);
    for (const key of ["base", "axis", "from", "to", "change"]) if (typeof raw[key] !== "string") problems.push(`${key} must be a string`);
    if (typeof raw.base === "string" && !units.has(raw.base)) problems.push(`base ${raw.base} is not in the corpus`);
    if (problems.length > 0) errors.push(`${file}:${line}: ${problems.join("; ")}`);
    else if (units.has(raw.id)) errors.push(`${file}:${line}: duplicate unit id`);
    else units.set(raw.id, raw);
  }
}
var RATER_ID, ISO_TIME, VOTE_KEYS, CHOICES2, KINDS, isObject, isTime, isCount, featureCache, itemId, QUANTILE_POINTS, MIN_UNITS_FOR_QUANTILES;
var init_votes = __esm({
  "src/study/votes.ts"() {
    "use strict";
    init_fit();
    init_features();
    init_grid();
    init_model();
    init_score();
    init_indent();
    RATER_ID = /^(gh|local)-[a-z0-9][a-z0-9._-]{0,63}$/;
    ISO_TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,9})?Z$/;
    VOTE_KEYS = /* @__PURE__ */ new Set(["v", "rater", "a", "b", "choice", "kind", "repeatOf", "ms", "servedAt", "at", "seq", "view", "theme", "client"]);
    CHOICES2 = /* @__PURE__ */ new Set(["a", "b", "same", "skip"]);
    KINDS = /* @__PURE__ */ new Set(["pair", "repeat", "check", "variant"]);
    isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
    isTime = (value) => typeof value === "string" && ISO_TIME.test(value) && Number.isFinite(Date.parse(value));
    isCount = (value) => Number.isInteger(value) && value >= 0;
    featureCache = /* @__PURE__ */ new Map();
    itemId = (rater, seq) => `${rater}#${seq}`;
    QUANTILE_POINTS = [0.5, 0.75, 0.9, 0.95, 0.98, 0.99, 0.995, 0.999];
    MIN_UNITS_FOR_QUANTILES = 50;
  }
});

// src/study/variants.ts
function variantReport(votes, units, model) {
  const rows = /* @__PURE__ */ new Map();
  for (const vote of votes) {
    if (vote.kind !== "variant" || vote.choice === "skip") continue;
    const a = units.get(vote.a);
    const b = units.get(vote.b);
    const variant = isVariant(a) ? a : isVariant(b) ? b : void 0;
    if (!a || !b || !variant) continue;
    const formOf = (unit) => unit === variant ? variant.to : variant.from;
    const forms = [variant.from, variant.to].sort();
    const key = `${variant.axis}
${forms.join("\n")}`;
    const row = rows.get(key) ?? { axis: variant.axis, forms, picked: [0, 0], same: 0, modelAgrees: 0, views: {} };
    row.views[vote.view ?? "normal"] = (row.views[vote.view ?? "normal"] ?? 0) + 1;
    if (vote.choice === "same") row.same++;
    else {
      const chosen = vote.choice === "a" ? a : b;
      const other = chosen === a ? b : a;
      row.picked[forms.indexOf(formOf(chosen))]++;
      if (unitPoint(chosen, model).badness < unitPoint(other, model).badness) row.modelAgrees++;
    }
    rows.set(key, row);
  }
  return [...rows.values()].sort((left, right) => left.axis.localeCompare(right.axis));
}
function variantMarkdown(rows) {
  const lines = ["| axis | form A | form B | picked A | picked B | same | model agrees |", "|---|---|---|---|---|---|---|"];
  for (const row of rows) {
    const decisive2 = row.picked[0] + row.picked[1];
    const pct4 = (n) => decisive2 ? `${Math.round(100 * n / decisive2)}%` : "\u2013";
    lines.push(
      `| ${row.axis} | ${row.forms[0]} | ${row.forms[1]} | ${row.picked[0]} (${pct4(row.picked[0])}) | ${row.picked[1]} (${pct4(row.picked[1])}) | ${row.same} | ${pct4(row.modelAgrees)} |`
    );
  }
  return lines.join("\n");
}
var isVariant;
var init_variants = __esm({
  "src/study/variants.ts"() {
    "use strict";
    init_votes();
    isVariant = (unit) => Boolean(unit && "base" in unit);
  }
});

// src/study/check.ts
function logChoose(n, k) {
  let sum = 0;
  for (let i = 1; i <= k; i++) sum += Math.log((n - k + i) / i);
  return sum;
}
function upperTail(n, k) {
  if (k <= 0) return 1;
  let p = 0;
  for (let i = k; i <= n; i++) p += Math.exp(logChoose(n, i) - n * Math.LN2);
  return Math.min(1, p);
}
function binomialTwoSided(n, k) {
  if (n === 0) return 1;
  return Math.min(1, 2 * upperTail(n, Math.max(k, n - k)));
}
function sideStats(votes) {
  const decisive2 = votes.filter((vote) => vote.choice === "a" || vote.choice === "b");
  const left = decisive2.filter((vote) => vote.choice === "a").length;
  return { decisive: decisive2.length, left, p: binomialTwoSided(decisive2.length, left) };
}
function picked(vote) {
  if (vote.choice === "a") return vote.a;
  if (vote.choice === "b") return vote.b;
  return vote.choice === "same" ? "same" : void 0;
}
function repeatStats(votes) {
  const bySeq = new Map(votes.map((vote) => [vote.seq, vote]));
  const stats = { pairs: 0, agree: 0, unknown: 0, notMirrored: 0 };
  for (const repeat of votes.filter((vote) => vote.kind === "repeat")) {
    const original = bySeq.get(repeat.repeatOf);
    if (!original || original.seq >= repeat.seq) {
      stats.unknown++;
      continue;
    }
    if (original.a !== repeat.b || original.b !== repeat.a) stats.notMirrored++;
    const first = picked(original);
    const again = picked(repeat);
    if (first === void 0 || again === void 0) continue;
    stats.pairs++;
    if (first === again) stats.agree++;
  }
  return stats;
}
function clearlyBetter(vote, units, model) {
  const left = percentileOf(model, unitPoint(units.get(vote.a), model).badness);
  const right = percentileOf(model, unitPoint(units.get(vote.b), model).badness);
  if (Math.abs(left - right) < CHECK_GAP) return void 0;
  return left < right ? vote.a : vote.b;
}
function checkStats(votes, units, model) {
  let n = 0;
  let expected = 0;
  for (const vote of votes.filter((v) => v.kind === "check" && (v.choice === "a" || v.choice === "b"))) {
    const better = clearlyBetter(vote, units, model);
    if (!better) continue;
    n++;
    if (picked(vote) === better) expected++;
  }
  return { n, expected, p: upperTail(n, n - expected) };
}
function readingFloorMs(lines) {
  return FLOOR_BASE_MS + FLOOR_PER_LINE_MS * lines;
}
function speedStats(votes, units) {
  const answered = votes.filter((vote) => vote.choice !== "skip");
  const floors = answered.map((vote) => readingFloorMs(unitLines2(units.get(vote.a)) + unitLines2(units.get(vote.b))));
  return {
    medianMs: median2(answered.map((vote) => vote.ms)),
    medianFloorMs: median2(floors),
    medianRatio: median2(answered.map((vote, i) => vote.ms / floors[i]))
  };
}
function paceStats(votes) {
  const times = votes.map((vote) => time(vote.at)).sort((a, b) => a - b);
  let maxPerMinute = 0;
  for (let i = 0; i + WINDOW - 1 < times.length; i++) {
    const minutes = Math.max((times[i + WINDOW - 1] - times[i]) / 6e4, 1 / 60);
    maxPerMinute = Math.max(maxPerMinute, (WINDOW - 1) / minutes);
  }
  let longest = 0;
  let runStart = times[0] ?? 0;
  for (let i = 1; i < times.length; i++) {
    if (times[i] - times[i - 1] >= PAUSE_MS) runStart = times[i];
    longest = Math.max(longest, times[i] - runStart);
  }
  const ms = votes.map((vote) => vote.ms);
  const mean2 = ms.reduce((a, b) => a + b, 0) / (ms.length || 1);
  const sd = Math.sqrt(ms.reduce((a, b) => a + (b - mean2) ** 2, 0) / (ms.length || 1));
  return { maxPerMinute, longestRunMinutes: longest / 6e4, msSpread: mean2 > 0 ? sd / mean2 : 0 };
}
function timingStats(votes, now) {
  const stats = { forged: 0, overlong: 0, future: 0 };
  for (const vote of votes) {
    if (time(vote.at) > now + 10 * 6e4) stats.future++;
    if (!vote.servedAt) continue;
    const elapsed = time(vote.at) - time(vote.servedAt);
    if (elapsed < 0) stats.forged++;
    else if (vote.ms > elapsed + CLOCK_SLACK_MS) stats.overlong++;
  }
  return stats;
}
function raterStats(votes, units, model, now = Date.now()) {
  const answered = votes.filter((vote) => vote.choice !== "skip");
  const tieCount = answered.filter((vote) => vote.choice === "same").length;
  return {
    votes: votes.length,
    sides: sideStats(votes),
    repeats: repeatStats(votes),
    checks: checkStats(votes, units, model),
    speed: speedStats(votes, units),
    pace: paceStats(votes),
    ties: { n: tieCount, share: answered.length ? tieCount / answered.length : 0 },
    timing: timingStats(votes, now)
  };
}
function rejectReasons(s) {
  const reasons = [];
  const leftShare = s.sides.decisive ? s.sides.left / s.sides.decisive : 0.5;
  if (s.timing.forged > 0) reasons.push(`${s.timing.forged} answers are timed before their pair was served`);
  if (s.sides.decisive >= 20 && Math.abs(leftShare - 0.5) >= 0.45) reasons.push(`picked the left side ${pct2(leftShare)} of ${s.sides.decisive} times`);
  if (s.votes >= 10 && s.speed.medianRatio < 0.25) reasons.push(`median answer ${Math.round(s.speed.medianMs)} ms, under a quarter of the reading floor`);
  return reasons;
}
function flagReasons(s) {
  const reasons = [];
  const leftShare = s.sides.decisive ? s.sides.left / s.sides.decisive : 0.5;
  if (s.sides.p < 0.01 && Math.abs(leftShare - 0.5) >= 0.1) reasons.push(`side bias: left ${pct2(leftShare)} of ${s.sides.decisive} (p = ${s.sides.p.toPrecision(2)})`);
  if (s.repeats.pairs >= 5 && s.repeats.agree / s.repeats.pairs < 0.6) reasons.push(`mirrored repeats agree ${s.repeats.agree}/${s.repeats.pairs}`);
  if (s.repeats.unknown > 0) reasons.push(`${s.repeats.unknown} repeats point at no earlier answer`);
  if (s.repeats.notMirrored > 0) reasons.push(`${s.repeats.notMirrored} repeats are not the mirrored pair`);
  if (s.checks.n >= 5 && s.checks.p < 0.05) reasons.push(`check pairs answered against the clear side ${s.checks.n - s.checks.expected}/${s.checks.n}`);
  if (s.votes >= 10 && s.speed.medianRatio < 1) reasons.push(`median answer ${Math.round(s.speed.medianMs)} ms, below the reading floor (${Math.round(s.speed.medianFloorMs)} ms)`);
  if (s.pace.maxPerMinute > 30) reasons.push(`${Math.round(s.pace.maxPerMinute)} votes per minute over ${WINDOW} answers`);
  if (s.pace.longestRunMinutes > 90) reasons.push(`${Math.round(s.pace.longestRunMinutes)} minutes without a 2-minute pause`);
  if (s.votes >= 30 && s.pace.msSpread < 0.1) reasons.push("answer times are almost identical");
  if (s.votes >= 20 && s.ties.share > 0.6) reasons.push(`"same" for ${pct2(s.ties.share)} of answers`);
  if (s.timing.overlong > 0) reasons.push(`${s.timing.overlong} answers report more time than passed since the pair was served`);
  if (s.timing.future > 0) reasons.push(`${s.timing.future} answers are dated in the future`);
  return reasons;
}
function checkRater(input, units, model, now = Date.now()) {
  const stats = raterStats(input.votes, units, model, now);
  const rejected = rejectReasons(stats);
  if (input.errors.length > 0) rejected.unshift(`${input.errors.length} invalid lines or files`);
  if (input.rater.startsWith("gh-") && input.profile?.consent !== true) rejected.unshift("no consent recorded in profile.json");
  const flagged = flagReasons(stats);
  const verdict = rejected.length > 0 ? "rejected" : flagged.length > 0 ? "flagged" : "clean";
  return { rater: input.rater, verdict, reasons: [...rejected, ...flagged], errors: input.errors, stats };
}
function worst(verdicts) {
  return verdicts.reduce((a, b) => RANK[b] > RANK[a] ? b : a, "clean");
}
function checkBatch(data, units, model, now = Date.now()) {
  const raters = /* @__PURE__ */ new Set([...data.votes.map((vote) => vote.rater), ...data.errors.flatMap((e) => e.rater ? [e.rater] : [])]);
  const reports = [...raters].sort().map(
    (rater) => checkRater(
      {
        rater,
        votes: data.votes.filter((vote) => vote.rater === rater).sort((a, b) => a.seq - b.seq),
        profile: data.profiles.get(rater),
        errors: data.errors.filter((e) => e.rater === rater).map((e) => e.message)
      },
      units,
      model,
      now
    )
  );
  const errors = data.errors.filter((e) => !e.rater).map((e) => e.message);
  const verdict = errors.length > 0 ? "rejected" : worst(reports.map((r) => r.verdict));
  return { verdict, raters: reports, errors };
}
function statsLines(s) {
  return [
    `| votes | ${s.votes} |`,
    `| left side | ${s.sides.left}/${s.sides.decisive} (p = ${s.sides.p.toPrecision(2)}) |`,
    `| mirrored repeats agree | ${s.repeats.agree}/${s.repeats.pairs} |`,
    `| clear check pairs on the clear side | ${s.checks.expected}/${s.checks.n} |`,
    `| median answer / reading floor | ${Math.round(s.speed.medianMs)} ms / ${Math.round(s.speed.medianFloorMs)} ms |`,
    `| fastest pace | ${s.pace.maxPerMinute.toFixed(1)} per minute |`,
    `| longest run without a pause | ${Math.round(s.pace.longestRunMinutes)} min |`,
    `| "same" answers | ${s.ties.n} (${pct2(s.ties.share)}) |`
  ];
}
function inert(message) {
  return message.replace(/[`<>@[\]()*_|\\]/g, " ").slice(0, 300);
}
function formatCheckMarkdown(report, maxErrors = 20) {
  const out2 = [`## Vote check: ${report.verdict}`, ""];
  for (const message of report.errors.slice(0, maxErrors)) out2.push(`- ${inert(message)}`);
  for (const rater of report.raters) {
    out2.push(`### ${inert(rater.rater)}: ${rater.verdict}`, "");
    for (const reason of rater.reasons) out2.push(`- ${reason}`);
    for (const message of rater.errors.slice(0, maxErrors)) out2.push(`  - ${inert(message)}`);
    out2.push("", "| | |", "|---|---|", ...statsLines(rater.stats), "");
  }
  out2.push("Votes are never judged by whether they agree with other raters; only self-consistency and pace count.");
  return out2.join("\n");
}
var FLOOR_BASE_MS, FLOOR_PER_LINE_MS, CHECK_GAP, median2, time, unitLines2, WINDOW, PAUSE_MS, CLOCK_SLACK_MS, pct2, RANK;
var init_check = __esm({
  "src/study/check.ts"() {
    "use strict";
    init_model();
    init_votes();
    FLOOR_BASE_MS = 1e3;
    FLOOR_PER_LINE_MS = 40;
    CHECK_GAP = 40;
    median2 = (xs) => {
      if (xs.length === 0) return 0;
      const sorted = [...xs].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    };
    time = (iso) => Date.parse(iso);
    unitLines2 = (unit) => unit ? unit.endLine - unit.startLine + 1 : 0;
    WINDOW = 20;
    PAUSE_MS = 2 * 6e4;
    CLOCK_SLACK_MS = 5e3;
    pct2 = (x2) => `${Math.round(100 * x2)}%`;
    RANK = { clean: 0, flagged: 1, rejected: 2 };
  }
});

// src/study/profile.ts
function plainLabel(key) {
  return PLAIN[key] ?? FEATURES.find((f) => f.key === key)?.label ?? key;
}
function known(votes, units) {
  return votes.filter((vote) => units.has(vote.a) && units.has(vote.b));
}
function personalWeights(votes, units, model) {
  const prior = priorOf(model);
  const { decisive: decisive2, ties: ties2 } = observations(votes.filter(usable), units, model);
  const fitted = fitWeightsTies(decisive2, ties2, prior, PROFILE_LAMBDA, 2500);
  const priorTotal = prior.reduce((s, w) => s + Math.abs(w), 0);
  const fittedTotal = fitted.reduce((s, w) => s + Math.abs(w), 0) || 1;
  return { n: decisive2.length + ties2.length, weights: fitted.map((w) => w * priorTotal / fittedTotal) };
}
function consistencyOf(votes, units, model) {
  const { session, ratings } = toSession(votes, units, model);
  const { pairs, agree } = repeatAgreement(session, ratings, "same-view");
  return pairs > 0 ? agree / pairs : null;
}
function topDrivers(personal, prior, count2) {
  const deltas = personal.map((w, i) => w - prior[i]);
  const total = deltas.reduce((s, d) => s + Math.abs(d), 0);
  if (total < 1e-9) return [];
  return FIT_KEYS.map((key, i) => ({ key, delta: deltas[i] })).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, count2).map(({ key, delta }) => ({ key, label: plainLabel(key), direction: delta > 0 ? "more" : "less", strength: Math.abs(delta) / total }));
}
function readingProfile(votes, units, model) {
  const own = known(votes, units);
  const prior = priorOf(model);
  const { n, weights } = personalWeights(own, units, model);
  const total = Object.values(model.weights).reduce((s, w) => s + Math.abs(w), 0) || 1;
  return {
    n,
    consistency: consistencyOf(own, units, model),
    top: topDrivers(weights, prior, 3),
    weights: Object.fromEntries(FIT_KEYS.map((key, i) => [key, Math.round(weights[i] * total * 1e4) / 1e4]).filter(([, w]) => w !== 0))
  };
}
function personalModel(votes, units, model) {
  const own = known(votes, units);
  const { weights } = personalWeights(own, units, model);
  const rater = own[0]?.rater ?? "reader";
  return withWeights(model, weights, [...units.values()], `personal:${rater}`);
}
var PROFILE_LAMBDA, PLAIN, usable;
var init_profile = __esm({
  "src/study/profile.ts"() {
    "use strict";
    init_fit();
    init_features();
    init_votes();
    PROFILE_LAMBDA = 3;
    PLAIN = {
      para_max: "long blocks without a blank line",
      para_p50: "long paragraphs",
      monolith_share: "code that is one solid block",
      overblank: "scattered single lines between blanks",
      blank_ratio: "blank lines",
      depth_max: "deep nesting",
      depth_mean: "code that sits deep in indentation",
      jaggedness: "zig-zag indentation",
      deep_share: "lines four or more levels deep",
      ink_p90: "dense lines",
      runs_p90: "busy lines that switch between words and symbols",
      symbol_ratio: "symbol-heavy code",
      inline_nesting_max: "brackets nested on one line",
      len_p95: "long lines",
      len_std: "ragged line lengths",
      long_share: "lines wider than the screen",
      overflow_rows: "functions taller than the screen",
      cascade_run_max: "ladders of ternaries or boolean operators",
      chain_run_max: "long method chains",
      inline_ternary_max: "several ternaries on one line",
      logic_per_line: "packed logic on a line",
      align_share: "aligned = and : columns",
      repeat_share: "repeating line patterns",
      prefix_share: "lines that start the same way",
      shape_entropy: "irregular lines with no pattern",
      short_word_share: "one- and two-letter names",
      long_word_share: "very long names",
      comment_share: "comments",
      vocab_richness: "many different names in play",
      name_len_mean: "long names on average"
    };
    usable = (vote) => vote.kind !== "repeat" && vote.choice !== "skip";
  }
});

// src/study/train.ts
function consistencyOf2(report) {
  const { pairs, agree } = report.stats.repeats;
  return pairs >= 5 ? agree / pairs : void 0;
}
function splitNewest(votes, share) {
  const pairs = votes.filter((vote) => vote.kind === "pair" && counted(vote)).sort((a, b) => a.at.localeCompare(b.at) || a.seq - b.seq);
  const cut = pairs.length - Math.floor(pairs.length * share);
  return { older: pairs.slice(0, cut), newest: pairs.slice(cut).filter(decisive) };
}
function eligibleRaters(votes, profiles, units, current, opts) {
  const byRater = /* @__PURE__ */ new Map();
  for (const vote of votes) {
    if (!byRater.has(vote.rater)) byRater.set(vote.rater, []);
    byRater.get(vote.rater).push(vote);
  }
  const raters = [];
  const excluded = [];
  for (const [rater, own] of [...byRater].sort(([a], [b]) => a.localeCompare(b))) {
    const report = checkRater({ rater, votes: own, profile: profiles.get(rater), errors: [] }, units, current, opts.now);
    if (report.verdict === "rejected") {
      excluded.push({ rater, why: report.reasons.join("; ") });
      continue;
    }
    const { older, newest } = splitNewest(own, opts.newestShare);
    const data = {
      rater,
      consistency: consistencyOf2(report),
      older: observations(older, units, current),
      newest: observations(newest, units, current).decisive,
      checks: observations(own.filter((vote) => vote.kind === "check" && decisive(vote)), units, current).decisive
    };
    if (data.older.decisive.length === 0) excluded.push({ rater, why: "no decisive pair votes" });
    else raters.push(data);
  }
  return { raters, excluded };
}
function hashOf(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
function shuffled(items, random) {
  const out2 = [...items];
  for (let i = out2.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out2[i], out2[j]] = [out2[j], out2[i]];
  }
  return out2;
}
function raterBudget(rater, opts) {
  const full = Math.min(opts.cap, rater.older.decisive.length + rater.older.ties.length);
  const inconsistent = rater.consistency !== void 0 && rater.consistency < opts.minConsistency;
  return inconsistent ? Math.floor(full / 2) : full;
}
function capped(rater, opts) {
  const all = [
    ...rater.older.decisive.map((c) => ({ c, tie: void 0 })),
    ...rater.older.ties.map((tie) => ({ c: void 0, tie }))
  ];
  const kept = shuffled(all, rng(hashOf(rater.rater) ^ opts.seed)).slice(0, raterBudget(rater, opts));
  return { decisive: kept.flatMap((o) => o.c ? [o.c] : []), ties: kept.flatMap((o) => o.tie ? [o.tie] : []) };
}
function fitPooled(raters, prior, lambda, opts) {
  const parts = raters.map((rater) => capped(rater, opts));
  return fitWeightsTies(parts.flatMap((p) => p.decisive), parts.flatMap((p) => p.ties), prior, lambda, opts.iters);
}
function foldsOf(raters, folds) {
  const count2 = Math.min(folds, raters.length);
  return Array.from({ length: count2 }, (_, f) => raters.filter((_2, i) => i % count2 === f));
}
function leaveOneRaterOut(raters, prior, lambda, opts) {
  const out2 = [];
  for (const fold of foldsOf(raters, opts.folds)) {
    const weights = fitPooled(raters.filter((r) => !fold.includes(r)), prior, lambda, opts);
    for (const rater of fold) {
      const test = rater.older.decisive;
      out2.push({ rater: rater.rater, n: test.length, current: accuracy(prior, test), candidate: accuracy(weights, test) });
    }
  }
  return out2;
}
function perRaterMean(rows, pick) {
  const scored = rows.filter((row) => row.n > 0);
  return scored.reduce((sum, row) => sum + pick(row), 0) / (scored.length || 1);
}
function summarise(rows) {
  const current = perRaterMean(rows, (row) => row.current);
  const candidate = perRaterMean(rows, (row) => row.candidate);
  return {
    current,
    candidate,
    gain: candidate - current,
    improved: rows.filter((row) => row.n > 0 && row.candidate > row.current).length,
    worsened: rows.filter((row) => row.n > 0 && row.candidate < row.current).length
  };
}
function scoreOn(raters, pick, prior, weights) {
  return raters.map((rater) => {
    const test = pick(rater);
    return { rater: rater.rater, n: test.length, current: accuracy(prior, test), candidate: accuracy(weights, test) };
  });
}
function checkAgreement(raters, prior, weights) {
  const all = raters.flatMap((rater) => rater.checks);
  return { n: all.length, current: accuracy(prior, all), candidate: accuracy(weights, all) };
}
function gate(result, opts) {
  const { loroSummary: loro, newestSummary: newest, checks } = result;
  const conditions = [
    { ok: result.raters >= opts.minRaters, text: `${result.raters} eligible raters (need ${opts.minRaters})` },
    { ok: loro.gain >= opts.margin, text: `held-out raters: ${points(loro.candidate)} vs ${points(loro.current)}, gain ${points(loro.gain)} (need ${points(opts.margin)})` },
    { ok: loro.improved > loro.worsened, text: `held-out raters helped ${loro.improved}, hurt ${loro.worsened}` },
    { ok: newest.gain >= 0 && result.newest.some((row) => row.n > 0), text: `newest votes: ${points(newest.candidate)} vs ${points(newest.current)}` },
    { ok: checks.n > 0 && checks.candidate >= checks.current, text: `check pairs (${checks.n}): ${points(checks.candidate)} vs ${points(checks.current)}` }
  ];
  return { propose: conditions.every((c) => c.ok), conditions };
}
function chooseLambda(results) {
  return results.reduce((best, next) => {
    const better = next.summary.candidate > best.summary.candidate;
    const tieStronger = next.summary.candidate === best.summary.candidate && next.lambda > best.lambda;
    return better || tieStronger ? next : best;
  }).lambda;
}
function train(votes, profiles, units, current, options = {}) {
  const opts = { ...DEFAULT_TRAIN, ...options };
  const { raters, excluded } = eligibleRaters(votes, profiles, units, current, opts);
  const prior = priorOf(current);
  const lambdas = opts.lambdas.map((lambda2) => {
    const rows = leaveOneRaterOut(raters, prior, lambda2, opts);
    return { lambda: lambda2, rows, summary: summarise(rows) };
  });
  const lambda = chooseLambda(lambdas);
  const chosen = lambdas.find((l) => l.lambda === lambda);
  const weights = raters.length > 0 ? fitPooled(raters, prior, lambda, opts) : prior;
  const newest = scoreOn(raters, (r) => r.newest, prior, weights);
  const partial = {
    raters: raters.length,
    excluded,
    lambda,
    lambdas: lambdas.map(({ lambda: l, summary }) => ({ lambda: l, summary })),
    loro: chosen?.rows ?? [],
    loroSummary: chosen?.summary ?? summarise([]),
    newest,
    newestSummary: summarise(newest),
    checks: checkAgreement(raters, prior, weights),
    prior,
    weights
  };
  return { ...partial, gate: gate(partial, opts) };
}
function candidateModel(result, current, units, name) {
  return withWeights(current, result.weights, units, name);
}
function weightTable(current, candidate) {
  const rows = FIT_KEYS.map((key) => ({ key, from: current.weights[key] ?? 0, to: candidate.weights[key] ?? 0 })).filter((row) => row.from !== 0 || row.to !== 0).sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from));
  return ["| feature | current | candidate | change |", "|---|---:|---:|---:|", ...rows.map((r) => `| ${r.key} | ${r.from} | ${r.to} | ${(r.to - r.from).toFixed(3)} |`)];
}
function movedUnits(current, candidate, units, top) {
  const before = corpusPercentiles(units, current);
  const after = corpusPercentiles(units, candidate);
  const moved = units.map((unit) => ({ id: unit.id, from: before.get(unit.id), to: after.get(unit.id) })).sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from)).slice(0, top);
  return ["| unit | percentile now | candidate |", "|---|---:|---:|", ...moved.map((m) => `| \`${m.id}\` | ${Math.round(m.from)} | ${Math.round(m.to)} |`)];
}
function heldOutTable(rows) {
  return ["| rater | votes | current | candidate |", "|---|---:|---:|---:|", ...rows.map((r) => `| ${r.rater} | ${r.n} | ${points(r.current)} | ${points(r.candidate)} |`)];
}
function formatTrainReport(result, current, candidate, units) {
  const verdict = result.gate.propose ? "propose the candidate" : "keep the current model";
  return [
    `# Training run: ${verdict}`,
    "",
    ...result.gate.conditions.map((c) => `- [${c.ok ? "x" : " "}] ${c.text}`),
    "",
    `\u03BB = ${result.lambda}, chosen by leave-one-rater-out on the older votes (${result.lambdas.map((l) => `\u03BB ${l.lambda}: ${points(l.summary.candidate)}`).join(", ")}).`,
    "Accuracy is per rater, then averaged, so each rater counts once. The newest votes and check pairs were never trained on.",
    "",
    "## Held-out raters",
    "",
    ...heldOutTable(result.loro),
    "",
    "## Newest votes",
    "",
    ...heldOutTable(result.newest),
    "",
    "## Weights",
    "",
    ...weightTable(current, candidate),
    "",
    "## Units that moved most",
    "",
    ...movedUnits(current, candidate, units, 20),
    "",
    ...result.excluded.length ? ["## Left out", "", ...result.excluded.map((e) => `- ${e.rater}: ${e.why}`), ""] : []
  ].join("\n");
}
var DEFAULT_TRAIN, decisive, counted, points;
var init_train = __esm({
  "src/study/train.ts"() {
    "use strict";
    init_fit();
    init_sample();
    init_check();
    init_votes();
    DEFAULT_TRAIN = {
      minRaters: 20,
      cap: 150,
      minConsistency: 0.6,
      lambdas: [1, 3, 10, 30],
      iters: 2500,
      folds: 10,
      newestShare: 0.15,
      margin: 0.02,
      seed: 1
    };
    decisive = (vote) => vote.choice === "a" || vote.choice === "b";
    counted = (vote) => decisive(vote) || vote.choice === "same";
    points = (x2) => `${(100 * x2).toFixed(1)}%`;
  }
});

// src/study/study-cli.ts
var study_cli_exports = {};
__export(study_cli_exports, {
  EXIT: () => EXIT,
  cmdStudy: () => cmdStudy
});
import { existsSync as existsSync6, mkdirSync, writeFileSync } from "node:fs";
import { join as join7, resolve as resolve4 } from "node:path";
import { parseArgs } from "node:util";
function loadCorpus(dir) {
  const corpus = readCorpus(resolve4(dir));
  if (corpus.units.size === 0) throw new Error(`no corpus units under ${dir}: ${corpus.errors.join("; ")}`);
  for (const error of corpus.errors.slice(0, 10)) console.error(`corpus: ${error}`);
  return corpus;
}
function check2(args) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { corpus: { type: "string", default: "data/corpus" }, model: { type: "string" }, format: { type: "string", default: "md" } }
  });
  if (positionals.length === 0) throw new Error("study check needs a rater directory or vote files");
  const missing = positionals.filter((path) => !existsSync6(path));
  if (missing.length > 0) throw new Error(`not found: ${missing.join(", ")}`);
  const corpus = loadCorpus(values.corpus);
  const data = readVotes(positionals.map((p) => resolve4(p)), corpus.units);
  const report = checkBatch(data, corpus.units, modelFrom(values.model));
  console.log(values.format === "json" ? JSON.stringify(report, null, 1) : formatCheckMarkdown(report));
  return VERDICT_EXIT[report.verdict];
}
function trainCommand(args) {
  const { values } = parseArgs({
    args,
    options: {
      votes: { type: "string", default: "data/votes" },
      corpus: { type: "string", default: "data/corpus" },
      current: { type: "string" },
      out: { type: "string", default: ".cache/candidate" },
      "min-raters": { type: "string", default: String(DEFAULT_TRAIN.minRaters) },
      cap: { type: "string", default: String(DEFAULT_TRAIN.cap) },
      margin: { type: "string", default: String(DEFAULT_TRAIN.margin) },
      lambdas: { type: "string", default: DEFAULT_TRAIN.lambdas.join(",") },
      folds: { type: "string", default: String(DEFAULT_TRAIN.folds) }
    }
  });
  const corpus = loadCorpus(values.corpus);
  const current = modelFrom(values.current);
  const data = existsSync6(values.votes) ? readVotes([resolve4(values.votes)], corpus.units) : { votes: [], profiles: /* @__PURE__ */ new Map(), errors: [] };
  for (const error of data.errors.slice(0, 20)) console.error(`votes: ${error.message}`);
  const result = train(data.votes, data.profiles, corpus.units, current, {
    minRaters: Number(values["min-raters"]),
    cap: Number(values.cap),
    margin: Number(values.margin),
    lambdas: numberList(values.lambdas),
    folds: Number(values.folds)
  });
  const units = [...corpus.units.values()];
  const candidate = candidateModel(result, current, units, `community-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}`);
  const report = formatTrainReport(result, current, candidate, units);
  const out2 = resolve4(values.out);
  mkdirSync(out2, { recursive: true });
  writeFileSync(join7(out2, "model.json"), JSON.stringify(candidate, null, 1) + "\n");
  writeFileSync(join7(out2, "report.md"), report + "\n");
  writeFileSync(join7(out2, "summary.json"), JSON.stringify({ propose: result.gate.propose, raters: result.raters, lambda: result.lambda, conditions: result.gate.conditions }, null, 1) + "\n");
  console.log(report);
  return result.gate.propose ? EXIT.ok : EXIT.keep;
}
function profile(args) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      votes: { type: "string", default: "data/votes" },
      corpus: { type: "string", default: "data/corpus" },
      model: { type: "string" },
      out: { type: "string" }
    }
  });
  const rater = positionals[0];
  if (!rater || !RATER_ID.test(rater)) throw new Error("study profile needs a rater id like gh-octocat");
  const dir = join7(resolve4(values.votes), rater);
  if (!existsSync6(dir)) throw new Error(`no votes for ${rater} in ${dir}`);
  const corpus = loadCorpus(values.corpus);
  const model = modelFrom(values.model);
  const { votes } = readVotes([dir], corpus.units);
  console.log(JSON.stringify(readingProfile(votes, corpus.units, model), null, 1));
  if (values.out) writeFileSync(resolve4(values.out), JSON.stringify(personalModel(votes, corpus.units, model), null, 1) + "\n");
  return EXIT.ok;
}
function variants(args) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { corpus: { type: "string", default: "data/corpus" }, model: { type: "string" } }
  });
  const corpus = loadCorpus(values.corpus);
  const { votes } = readVotes([resolve4(positionals[0] ?? "data/votes")], corpus.units);
  console.log(variantMarkdown(variantReport(votes, corpus.units, modelFrom(values.model))));
  return EXIT.ok;
}
function cmdStudy(args) {
  const [command, ...rest] = args;
  const run = COMMANDS[command ?? ""];
  if (!run) {
    console.log(USAGE);
    return command === void 0 || command === "help" ? EXIT.ok : EXIT.error;
  }
  try {
    return run(rest);
  } catch (error) {
    console.error(`skimlint study ${command}: ${error.message}`);
    return EXIT.error;
  }
}
var USAGE, EXIT, VERDICT_EXIT, modelFrom, numberList, COMMANDS;
var init_study_cli = __esm({
  "src/study/study-cli.ts"() {
    "use strict";
    init_variants();
    init_model();
    init_check();
    init_profile();
    init_train();
    init_votes();
    USAGE = `skimlint study: vote checks, training and reading profiles

Usage:
  skimlint study check <rater-dir|file...> [--corpus data/corpus] [--model FILE] [--format md|json]
  skimlint study train [--votes data/votes] [--corpus data/corpus] [--current FILE] [--out .cache/candidate]
                        [--min-raters 20] [--cap 150] [--margin 0.02] [--lambdas 1,3,10,30] [--folds 10]
  skimlint study variants [votes dir] [--corpus data/corpus]   per kind of rewrite: what voters chose
  skimlint study profile <rater> [--votes data/votes] [--corpus data/corpus] [--model FILE] [--out FILE]

Exit codes:
  check    0 clean, 10 flagged, 11 rejected
  train    0 propose the candidate, 10 keep the current model
  any      1 usage or input error`;
    EXIT = { ok: 0, error: 1, flagged: 10, rejected: 11, keep: 10 };
    VERDICT_EXIT = { clean: EXIT.ok, flagged: EXIT.flagged, rejected: EXIT.rejected };
    modelFrom = (file) => loadModel(resolve4(file ?? DEFAULT_MODEL));
    numberList = (text) => text.split(",").map(Number).filter((n) => Number.isFinite(n) && n > 0);
    COMMANDS = { check: check2, train: trainCommand, profile, variants };
  }
});

// src/study/corpus.ts
import { createHash as createHash2 } from "node:crypto";
import { readdirSync as readdirSync3, readFileSync as readFileSync12 } from "node:fs";
import { dirname as dirname4, join as join8, relative as relative4 } from "node:path";
function langOfExt(ext) {
  return EXT_LANG[ext.toLowerCase()] ?? ext.toLowerCase();
}
function slugFile(slug) {
  return slug.replace("/", "__");
}
function unitId(slug, sha, path, startLine, endLine) {
  return `${slug}@${sha.slice(0, 7)}:${path}#L${startLine}-${endLine}`;
}
function textHash2(text) {
  return createHash2("sha256").update(text, "utf8").digest("hex").slice(0, 16);
}
function isExcludedDir(name) {
  if (EXCLUDED_DIR.some((pattern2) => pattern2.test(name))) return true;
  return name.split(/[-_. ]+/).some((word2) => EXCLUDED_DIR_WORDS.has(word2.toLowerCase()));
}
function isExcludedPath(path) {
  const parts = path.split(/[\\/]/);
  const file = parts.pop() ?? "";
  if (parts.some(isExcludedDir)) return true;
  return EXCLUDED_FILE.some((pattern2) => pattern2.test(file));
}
function withoutTestModule(text) {
  const match = /^#\[cfg\(test\)\]\r?\n(?:#\[.*\]\r?\n)*(?:pub(?:\([\w:]+\))? )?mod \w+\s*\{/m.exec(text);
  return match ? text.slice(0, match.index) : text;
}
function looksGenerated(text) {
  return GENERATED_HEADER.test(text.split("\n", 8).join("\n"));
}
function classifyLicense(text) {
  const flat = text.replace(/\s+/g, " ");
  if (/GNU (?:AFFERO |LESSER )?GENERAL PUBLIC LICENSE/i.test(flat)) return "GPL-family";
  if (/Apache License,? Version 2\.0/i.test(flat)) return "Apache-2.0";
  if (/Permission is hereby granted, free of charge/i.test(flat)) return "MIT";
  if (/Permission to use, copy, modify, and\/?or distribute this software/i.test(flat)) return "ISC";
  if (/Redistribution and use in source and binary forms/i.test(flat)) {
    return /Neither the name|names of (?:its|the) contributors/i.test(flat) ? "BSD-3-Clause" : "BSD-2-Clause";
  }
  if (/This is free and unencumbered software released into the public domain/i.test(flat)) return "Unlicense";
  return null;
}
function chooseLicense(files) {
  for (const file of files.filter((candidate) => LICENSE_FILE.test(candidate.name))) {
    const license = classifyLicense(file.text);
    if (license && PERMISSIVE.has(license)) return { license, file: file.name };
  }
  return null;
}
function copyrightLines(text) {
  return text.split("\n").map((line) => line.trim()).filter((line) => /^(?:Copyright|©)\s+(?:\(c\)|©|\d|[A-Z])/.test(line)).slice(0, 5);
}
function copyrightHolder(line) {
  const text = line.replace(/^[\s/*#;:!-]+/, "");
  const prefix = COPYRIGHT_PREFIX.exec(text);
  if (!prefix) return null;
  const rest = text.slice(prefix[0].length);
  if (!/^(?:\([cC]\)|©|\d|[A-Z])/.test(rest) || /^(?:HOLDERS?|OWNERS?)\b/.test(rest)) return null;
  const holder = rest.replace(/^(?:\([cC]\)|©|[\d\s,\-–]|by\s)+/, "").split(/\.\s|,?\s*all rights reserved|\s<|\s\(|\buse of\b/i)[0].replace(/[\s.,;:]+$/, "").toLowerCase().replace(/\s+/g, " ");
  return holder.length > 1 ? holder : null;
}
function headerHolders(text) {
  const holders = text.split("\n", 40).map(copyrightHolder).filter((holder) => holder !== null);
  return [...new Set(holders)];
}
function isOwnHolder(holder, own) {
  for (const name of own) if (holder.includes(name) || name.includes(holder)) return true;
  return false;
}
function ownHolders(licenseText, headers) {
  const own = /* @__PURE__ */ new Set();
  for (const line of licenseText.split("\n")) {
    const holder = copyrightHolder(line);
    if (holder) own.add(holder);
  }
  const counts = /* @__PURE__ */ new Map();
  for (const file of headers) for (const holder of file) counts.set(holder, (counts.get(holder) ?? 0) + 1);
  const threshold = Math.max(3, 0.05 * headers.length);
  for (const [holder, count2] of counts) if (count2 >= threshold) own.add(holder);
  return own;
}
function seededRandom(seed) {
  let state = createHash2("sha256").update(seed).digest().readUInt32LE(0);
  return () => {
    state = state + 1831565813 >>> 0;
    let t = state;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function shuffle(items, random) {
  const out2 = [...items];
  for (let i = out2.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out2[i], out2[j]] = [out2[j], out2[i]];
  }
  return out2;
}
function bandsOf(candidates, bins) {
  const bands = Array.from({ length: bins }, () => []);
  const order = candidates.map((candidate, index) => ({ candidate, index })).sort((a, b) => a.candidate.badness - b.candidate.badness || a.index - b.index);
  order.forEach(({ candidate }, rank) => {
    const band = Math.min(bins - 1, Math.floor(rank * bins / order.length));
    bands[band].push(candidate);
  });
  return bands;
}
function takeTurns(queues, cap, state) {
  const deferred = queues.map(() => []);
  const nextOf = (band) => {
    for (let next = queues[band].shift(); next; next = queues[band].shift()) {
      if (state.seen.has(next.hash)) continue;
      if ((state.perFile.get(next.path) ?? 0) < cap) return next;
      deferred[band].push(next);
    }
    return void 0;
  };
  while (state.picked.length < state.max && queues.some((queue) => queue.length > 0)) {
    for (let band = 0; band < queues.length && state.picked.length < state.max; band++) {
      const next = nextOf(band);
      if (!next) continue;
      state.picked.push(next);
      state.seen.add(next.hash);
      state.perFile.set(next.path, (state.perFile.get(next.path) ?? 0) + 1);
    }
  }
  return deferred;
}
function stratifiedSample(candidates, opt) {
  const random = seededRandom(opt.seed);
  let queues = bandsOf(candidates, opt.bins).map((band) => shuffle(band, random));
  const state = { picked: [], perFile: /* @__PURE__ */ new Map(), seen: /* @__PURE__ */ new Set(), max: opt.max };
  for (let cap = opt.perFile; state.picked.length < opt.max && queues.some((queue) => queue.length > 0); cap *= 2) {
    queues = takeTurns(queues, cap, state);
  }
  return state.picked;
}
function repoFiles(dir, lang, skip = []) {
  const extensions = LANG_EXTENSIONS[lang] ?? [lang];
  return walk(dir, { extensions, ignore: [], templates: false }).map((abs) => ({ abs, path: relative4(dir, abs).split("\\").join("/"), ext: abs.slice(abs.lastIndexOf(".") + 1).toLowerCase() })).filter((file) => !isExcludedPath(file.path) && !skip.some((prefix) => file.path.startsWith(prefix)));
}
function readSource(abs) {
  try {
    const text = readFileSync12(abs, "utf8");
    return looksGenerated(text) ? null : withoutTestModule(text);
  } catch {
    return null;
  }
}
function repoFeatures(dir, lang, viewport, skip = []) {
  const features = [];
  let files = 0;
  for (const file of repoFiles(dir, lang, skip)) {
    const text = readSource(file.abs);
    if (text === null) continue;
    const analyzed = analyzeText(text, { segment: DEFAULT_SEGMENT, viewport });
    if (analyzed.skipped) continue;
    files++;
    for (const unit of analyzed.units) if (unitKind(unit.features) === "code") features.push(unit.features);
  }
  return { files, features };
}
function linesOf(text) {
  return text.replace(/\r\n?/g, "\n").split("\n");
}
function fileUnits(repo, file, text, scoring) {
  const scored = scoreText(text, { segment: DEFAULT_SEGMENT, viewport: scoring.viewport, specs: scoring.specs, norms: scoring.norms });
  if (scored.skipped) return [];
  const lines = linesOf(text);
  return scored.units.filter((unit) => unit.kind === "code").filter((unit) => unit.end - unit.start >= UNIT_LINES.min && unit.end - unit.start <= UNIT_LINES.max).map((unit) => {
    const body = lines.slice(unit.start, unit.end).join("\n");
    const startLine = unit.start + 1;
    return {
      badness: unit.badness,
      unit: {
        id: unitId(repo.slug, repo.sha, file.path, startLine, unit.end),
        repo: repo.slug,
        sha: repo.sha,
        path: file.path,
        ext: file.ext,
        lang: langOfExt(file.ext),
        startLine,
        endLine: unit.end,
        text: body,
        hash: textHash2(body)
      }
    };
  });
}
function licenseFilesIn(dir) {
  try {
    return readdirSync3(dir).filter((name) => LICENSE_FILE.test(name)).map((name) => ({ name, text: readFileSync12(join8(dir, name), "utf8") }));
  } catch {
    return [];
  }
}
function foreignFolder(root, repo, own, cache, folder) {
  if (folder === "." || folder === "") return false;
  const known2 = cache.get(folder);
  if (known2 !== void 0) return known2;
  const isForeign = (file) => {
    const license = classifyLicense(file.text);
    if (license && license !== repo.license) return true;
    const holders = file.text.split("\n").map(copyrightHolder).filter((holder) => holder !== null);
    return holders.length > 0 && !holders.some((holder) => isOwnHolder(holder, own));
  };
  const answer = licenseFilesIn(join8(root, folder)).some(isForeign) || foreignFolder(root, repo, own, cache, dirname4(folder));
  cache.set(folder, answer);
  return answer;
}
function thirdPartyTest(root, repo, headers) {
  const own = ownHolders(readFileSync12(join8(root, repo.licenseFile), "utf8"), [...headers.values()]);
  const cache = /* @__PURE__ */ new Map();
  return (path) => {
    if ((headers.get(path) ?? []).some((holder) => !isOwnHolder(holder, own))) return true;
    return foreignFolder(root, repo, own, cache, dirname4(path));
  };
}
function repoUnits(repo, dir, scoring) {
  const sources = repoFiles(dir, repo.lang, SKIP_PATHS[repo.slug]).map((file) => ({ file, text: readSource(file.abs) })).filter((source) => source.text !== null);
  const headers = new Map(sources.map(({ file, text }) => [file.path, headerHolders(text)]));
  const isThirdParty = thirdPartyTest(dir, repo, headers);
  const units = [];
  const thirdParty = [];
  for (const { file, text } of sources) {
    if (isThirdParty(file.path)) thirdParty.push(file.path);
    else units.push(...fileUnits(repo, file, text, scoring));
  }
  return { units, thirdParty };
}
function poolOf(repo, scored, opt) {
  const byHash = new Map(scored.map((entry) => [entry.unit.hash, entry.unit]));
  const candidates = scored.map((entry) => ({ path: entry.unit.path, badness: entry.badness, hash: entry.unit.hash }));
  const picked2 = stratifiedSample(candidates, { ...opt, seed: `${opt.seed}:${repo.slug}` });
  return picked2.map((candidate) => byHash.get(candidate.hash)).sort((a, b) => a.path.localeCompare(b.path) || a.startLine - b.startLine);
}
var SEEDS, CORPUS_VIEWPORT, UNIT_LINES, LANG_EXTENSIONS, EXT_LANG, EXCLUDED_DIR_WORDS, EXCLUDED_DIR, EXCLUDED_FILE, SKIP_PATHS, GENERATED_HEADER, PERMISSIVE, LICENSE_FILE, COPYRIGHT_PREFIX;
var init_corpus = __esm({
  "src/study/corpus.ts"() {
    "use strict";
    init_scan();
    init_walk();
    init_units();
    SEEDS = [
      { slug: "laravel/framework", sha: "c8f24c54fb5a54260286f0b02513212a1e0b4cd3", lang: "php", kind: "web-backend" },
      { slug: "composer/composer", sha: "479ab66d85de574d177d0f822521272f87781598", lang: "php", kind: "cli" },
      { slug: "nestjs/nest", sha: "910b0c709bd0c599589ae946d1b27cc906ec62b8", lang: "ts", kind: "web-backend" },
      { slug: "colinhacks/zod", sha: "9758cb66f47e82328f80ca59974dad0707f9ed48", lang: "ts", kind: "library" },
      { slug: "google-gemini/gemini-cli", sha: "8ba1fdb293b6647f5f66a0a2fe91cb590d16b6f6", lang: "ts", kind: "cli" },
      { slug: "sst/opencode", sha: "738db245125191b720fd5e98f27118fa879cbe01", lang: "ts", kind: "cli" },
      { slug: "excalidraw/excalidraw", sha: "b368c3bb37b29b7dcd583c6daf4e186eb3cb6053", lang: "tsx", kind: "web-frontend" },
      { slug: "bluesky-social/social-app", sha: "2d795887199711e0497721a37940d51ea6976952", lang: "tsx", kind: "app-frontend" },
      { slug: "shadcn-ui/ui", sha: "e4734c7c1a09272e5fad0713cee2b35979eedad4", lang: "tsx", kind: "ui-library" },
      { slug: "expressjs/express", sha: "43fca52d28a422c8be48fd489cbd4f2d6152bab6", lang: "js", kind: "web-backend" },
      { slug: "jquery/jquery", sha: "3a0ae6f4539985d5140a408d2d188b0ea7b2b22d", lang: "js", kind: "library" },
      { slug: "django/django", sha: "5af01c5de62d33bbe407e02ece4c8f8f2b7b5dde", lang: "py", kind: "web-backend" },
      { slug: "psf/requests", sha: "76dfda3dbbe33933fa68700320ad889a3b97aa6a", lang: "py", kind: "library" },
      { slug: "pandas-dev/pandas", sha: "d5894cd04eaca59acb7cf7b9ac9319821833a6f6", lang: "py", kind: "data" },
      { slug: "gohugoio/hugo", sha: "11898832e075404247e5de9b126f41291d111925", lang: "go", kind: "cli" },
      { slug: "junegunn/fzf", sha: "4ed1e6e8ce1d92845c2639cd7a6c7d8246f46238", lang: "go", kind: "cli" },
      { slug: "BurntSushi/ripgrep", sha: "3e85c6c148fdce38a99ceeb9d2780dc7b03b4a4f", lang: "rs", kind: "cli" },
      { slug: "tokio-rs/tokio", sha: "d64421a1fcd56d17b6a6347935246fbd22052b74", lang: "rs", kind: "runtime" },
      { slug: "spring-projects/spring-framework", sha: "66cce0bb3b3669c359ad74f926f040a74f406beb", lang: "java", kind: "framework" },
      { slug: "google/guava", sha: "d99e36da947b20b7d6067f13d1b087dab0758476", lang: "java", kind: "library" },
      { slug: "rails/rails", sha: "ad396eb06bc4510ab33e49f43f7952c348b795f4", lang: "rb", kind: "web-backend" },
      { slug: "sinatra/sinatra", sha: "2e3f79139154b8bfdaad7ad516f35dcb0e70446a", lang: "rb", kind: "web-backend" },
      { slug: "ktorio/ktor", sha: "c385467d41d3feae2d431a5220e1fd06e680ca53", lang: "kt", kind: "web-backend" },
      { slug: "JamesNK/Newtonsoft.Json", sha: "52fa3aef1f2cadcd3a3f874251eddc98d3efbbaa", lang: "cs", kind: "library" },
      { slug: "Alamofire/Alamofire", sha: "e2b7fd322870326a017e5612c99d66862e4256d2", lang: "swift", kind: "library" },
      // Added later. New repos go at the end so the manifest keeps the earlier entries in place.
      { slug: "gastownhall/beads", sha: "c9d5848a9f844883f269ec59442bb95a0fdc5311", lang: "go", kind: "cli" },
      { slug: "meerkatcrm/meerkat-crm", sha: "485781e5f12f6667d9eadb4d722fbfbc27a8c018", lang: "go", kind: "web-backend" },
      { slug: "colbymchenry/codegraph", sha: "2571b3d11a82e945527ae2138d3f8ffa0cd89267", lang: "ts", kind: "cli" },
      { slug: "wuxiran/cc-pane", sha: "c72de29357805aff2ee675eb047116f2ab77d849", lang: "tsx", kind: "app" },
      { slug: "tony1223/better-agent-terminal", sha: "d4d14878adb6212c05e3a17494ab5d05c86d97d4", lang: "tsx", kind: "app" },
      { slug: "tirth8205/code-review-graph", sha: "bbdda4b9e4b4818a9f04d7ef96ac0e50da13f208", lang: "py", kind: "cli" },
      { slug: "DimitriFourny/vibeOS", sha: "95012b38d239eb24bb902412b7308bf8873d0edc", lang: "rs", kind: "app" },
      { slug: "jchultarsky/mirador", sha: "9d48e21bf097c8bdade41440c564d653d1d47a64", lang: "rs", kind: "cli" },
      { slug: "Louis-CFM/coucou", sha: "ff88a078217ea2855ea6d9d15fa2460dfb064faf", lang: "swift", kind: "app" }
    ];
    CORPUS_VIEWPORT = { cols: 120, rows: 50 };
    UNIT_LINES = { min: 6, max: 80 };
    LANG_EXTENSIONS = {
      php: ["php"],
      ts: ["ts", "mts", "cts"],
      tsx: ["tsx", "ts", "mts", "cts"],
      js: ["js", "mjs", "cjs", "jsx"],
      py: ["py"],
      go: ["go"],
      rs: ["rs"],
      java: ["java"],
      rb: ["rb"],
      kt: ["kt", "kts"],
      cs: ["cs"],
      swift: ["swift"]
    };
    EXT_LANG = {
      php: "php",
      ts: "ts",
      mts: "ts",
      cts: "ts",
      tsx: "tsx",
      js: "js",
      mjs: "js",
      cjs: "js",
      jsx: "jsx",
      py: "py",
      go: "go",
      rs: "rs",
      java: "java",
      rb: "rb",
      kt: "kt",
      kts: "kt",
      cs: "cs",
      swift: "swift"
    };
    EXCLUDED_DIR_WORDS = /* @__PURE__ */ new Set([
      "test",
      "tests",
      "testing",
      "testdata",
      "testutil",
      "testutils",
      "testlib",
      "testconsole",
      "testconfig",
      "testfixtures",
      "integration",
      "spec",
      "specs",
      "e2e",
      "fixture",
      "fixtures",
      "mock",
      "mocks",
      "fake",
      "fakes",
      "stub",
      "stubs",
      "stories",
      "storybook",
      "example",
      "examples",
      "demo",
      "demos",
      "sample",
      "samples",
      "doc",
      "docs",
      "bench",
      "benches",
      "benchmark",
      "benchmarks",
      "generated",
      "vendor",
      "vendored"
    ]);
    EXCLUDED_DIR = [/^__\w+__$/, /^third[-_]?party$/i, /^[a-z]+Tests?$/, /testing$/i];
    EXCLUDED_FILE = [
      /\.(?:test|spec|stories|story|e2e|bench|mock|fixture)\.[a-z]+$/i,
      /(?:^|[_.-])tests?\.[a-z]+$/i,
      /[_.-](?:spec|mock)\.[a-z]+$/i,
      /^test[-_]?(?:utils?|helpers?|setup)\.[a-z]+$/i,
      /[-_]test[-_]?(?:utils?|helpers?)\.[a-z]+$/i,
      /^testutil\.[a-z]+$/i,
      /(?:^|[_-])test[-_]?support\.[a-z]+$/i,
      /^mock(?:s|ed)?(?:[_-].*)?\.[a-z]+$/i,
      /^test[-_]/i,
      /^setup[-_]?tests?\.[a-z]+$/i,
      /^(?:vitest|jest|karma|playwright|cypress)\.[\w.]*config\.[a-z]+$/i,
      /^examples?[-_.]/i,
      /^conftest\.py$/,
      /(?:Tests?|TestCase|Spec|IT)\.(?:java|kt|cs|swift)$/,
      /^(?:Mock|Fake|Stub)[A-Z].*$/,
      /(?:^|[._-])generated[._-]/i,
      /\.(?:designer|g)\.cs$/i
    ];
    SKIP_PATHS = {
      "shadcn-ui/ui": ["apps/v4/registry/bases/base/", "apps/v4/registry/bases/aria/", "apps/v4/registry/bases/ui-sdk/"],
      "google/guava": ["android/guava/"],
      "gohugoio/hugo": ["tpl/internal/go_templates/"],
      // A shared test suite (contract cases on `testing.T`) kept in non-test files.
      "gastownhall/beads": ["backend/conformance/", "internal/tracker/conformance/"]
    };
    GENERATED_HEADER = /(?:code generated .* do not edit|@generated|auto-?generated|do not edit (?:this|manually))/i;
    PERMISSIVE = /* @__PURE__ */ new Set(["MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC"]);
    LICENSE_FILE = /^(?:LICEN[CS]E|COPYING|MIT-LICENSE|LICEN[CS]E-MIT|LICEN[CS]E-APACHE)(?:[.-][\w.-]+)?$/i;
    COPYRIGHT_PREFIX = /^(?:copyright|©)\b:?\s*/i;
  }
});

// src/study/corpus-cli.ts
var corpus_cli_exports = {};
__export(corpus_cli_exports, {
  cmdCorpus: () => cmdCorpus
});
import { execFileSync as execFileSync3 } from "node:child_process";
import { existsSync as existsSync7, mkdirSync as mkdirSync2, readdirSync as readdirSync4, readFileSync as readFileSync13, rmSync, statSync as statSync5, writeFileSync as writeFileSync2 } from "node:fs";
import { dirname as dirname5, join as join9, resolve as resolve5 } from "node:path";
import { parseArgs as parseArgs2 } from "node:util";
function say(text) {
  process.stdout.write(text);
}
function git(args, cwd) {
  return execFileSync3("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}
function headOf(dir) {
  try {
    return git(["rev-parse", "HEAD"], dir);
  } catch {
    return null;
  }
}
function cloneAt(seed, dir) {
  if (headOf(dir) === seed.sha) return;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync2(dirname5(dir), { recursive: true });
  git(["clone", "--quiet", "--depth", "1", "--no-checkout", `https://github.com/${seed.slug}.git`, dir]);
  git(["fetch", "--quiet", "--depth", "1", "origin", seed.sha], dir);
  git(["checkout", "--quiet", seed.sha], dir);
  const head = headOf(dir);
  if (head !== seed.sha) throw new Error(`${seed.slug}: checked out ${head}, expected ${seed.sha}`);
}
function rootFiles(dir) {
  return readdirSync4(dir).filter((name) => statSync5(join9(dir, name)).isFile()).sort().map((name) => ({ name, text: readFileSync13(join9(dir, name), "utf8") }));
}
function upstreamNotice(files) {
  return files.find((file) => /^NOTICE(?:\.(?:txt|md))?$/i.test(file.name))?.text ?? null;
}
function noticeEntry(repo, files) {
  const licenseText = files.find((file) => file.name === repo.licenseFile).text;
  const notice = upstreamNotice(files);
  const lines = [
    `== ${repo.slug} ==`,
    `Source:  https://github.com/${repo.slug}/tree/${repo.sha}`,
    `Commit:  ${repo.sha}`,
    `Licence: ${repo.license} (${repo.licenseFile} at that commit)`,
    ...copyrightLines(licenseText).map((line) => `         ${line}`),
    "",
    licenseText.trim()
  ];
  if (notice) lines.push("", `--- ${repo.slug}: NOTICE ---`, notice.trim());
  return lines.join("\n");
}
function selectedSeeds(only) {
  if (!only) return SEEDS;
  const wanted = new Set(only.split(","));
  return SEEDS.filter((seed) => wanted.has(seed.slug));
}
function aiHints(dir) {
  return AI_HINTS.filter((name) => existsSync7(join9(dir, name)));
}
function readManifest(dataDir) {
  return JSON.parse(readFileSync13(join9(dataDir, "manifest.json"), "utf8"));
}
function keptRepos(dataDir, fetched, partial) {
  if (!partial || !existsSync7(join9(dataDir, "manifest.json"))) return [];
  const touched = new Set(fetched.map((seed) => seed.slug));
  const seeded = new Set(SEEDS.map((seed) => seed.slug));
  return readManifest(dataDir).repos.filter((repo) => seeded.has(repo.slug) && !touched.has(repo.slug));
}
function fetchOne(seed, cacheDir) {
  const dir = join9(cacheDir, slugFile(seed.slug));
  cloneAt(seed, dir);
  const files = rootFiles(dir);
  const chosen = chooseLicense(files);
  const hints = aiHints(dir);
  if (!chosen) {
    say(`  ${seed.slug}: no permissive licence found at ${seed.sha.slice(0, 7)}, dropped
`);
    return null;
  }
  say(`  ${seed.slug} @${seed.sha.slice(0, 7)}: ${chosen.license} (${chosen.file})${hints.length ? `; agent files: ${hints.join(", ")}` : ""}
`);
  const repo = { ...seed, license: chosen.license, licenseFile: chosen.file };
  return { repo, notice: noticeEntry(repo, files) };
}
function keptNotices(repos, cacheDir) {
  return repos.map((repo) => noticeEntry(repo, rootFiles(join9(cacheDir, slugFile(repo.slug)))));
}
function cmdFetch(values) {
  const cacheDir = resolve5(values.cache);
  const dataDir = resolve5(values.data);
  const seeds = selectedSeeds(values.only);
  const fetched = seeds.map((seed) => fetchOne(seed, cacheDir)).filter((entry) => entry !== null);
  const kept = keptRepos(dataDir, seeds, Boolean(values.only));
  const order = new Map(SEEDS.map((seed, index) => [seed.slug, index]));
  const repos = [...kept, ...fetched.map((entry) => entry.repo)].sort((a, b) => (order.get(a.slug) ?? 0) - (order.get(b.slug) ?? 0));
  const notices = /* @__PURE__ */ new Map();
  keptNotices(kept, cacheDir).forEach((notice, i) => notices.set(kept[i].slug, notice));
  for (const entry of fetched) notices.set(entry.repo.slug, entry.notice);
  const manifest = { version: 1, createdAt: (/* @__PURE__ */ new Date()).toISOString(), repos };
  mkdirSync2(dataDir, { recursive: true });
  writeFileSync2(join9(dataDir, "manifest.json"), JSON.stringify(manifest, null, 1) + "\n");
  writeFileSync2(join9(dataDir, "NOTICE"), [NOTICE_HEADER, ...repos.map((repo) => notices.get(repo.slug))].join("\n\n") + "\n");
  say(`manifest: ${repos.length} repos \u2192 ${join9(dataDir, "manifest.json")}
`);
  return 0;
}
function badnessOf(features, norms, weightsName) {
  const specs = specsFor(weightsName);
  return features.map((values) => score(zScores(values, norms), specs, values.lines).badness);
}
function pooledScan(features, files, weightsName, roots) {
  const norms = fitNorms(features, FEATURES);
  const units = badnessOf(features, norms, weightsName).map((badness) => ({ badness }));
  const meta = { roots, files, skipped: [], units: units.length, dataUnits: 0, millis: 0, createdAt: (/* @__PURE__ */ new Date()).toISOString() };
  return { meta, norms, units, data: [], files: [] };
}
function cmdModel(values) {
  const cacheDir = resolve5(values.cache);
  const { repos } = readManifest(resolve5(values.data));
  const features = [];
  let files = 0;
  for (const repo of repos) {
    const found = repoFeatures(join9(cacheDir, slugFile(repo.slug)), repo.lang, CORPUS_VIEWPORT, SKIP_PATHS[repo.slug]);
    say(`  ${repo.slug}: ${found.files} files, ${found.features.length} code units
`);
    files += found.files;
    for (const unit of found.features) features.push(unit);
  }
  const slugs = repos.map((repo) => repo.slug);
  const model = buildModel(pooledScan(features, files, "v2", slugs), "v2", CORPUS_VIEWPORT);
  model.source.roots = slugs;
  const out2 = resolve5(values.out);
  mkdirSync2(dirname5(out2), { recursive: true });
  writeFileSync2(out2, JSON.stringify(model, null, 1) + "\n");
  say(`model: ${out2}
  ${files} files / ${features.length} units; thresholds info ${model.thresholds.info.toFixed(2)}, warning ${model.thresholds.warning.toFixed(2)}
`);
  return 0;
}
function removeStalePools(unitsDir, repos) {
  const current = new Set(repos.map((repo) => `${slugFile(repo.slug)}.jsonl`));
  for (const name of readdirSync4(unitsDir)) if (name.endsWith(".jsonl") && !current.has(name)) rmSync(join9(unitsDir, name));
}
function cmdExtract(values) {
  const cacheDir = resolve5(values.cache);
  const dataDir = resolve5(values.data);
  const model = loadModel(resolve5(values.model));
  const scoring = { norms: model.norms, specs: specsOf(model), viewport: model.viewport };
  const sample = { max: Number(values.max), bins: 10, perFile: 3, seed: values.seed };
  const unitsDir = join9(dataDir, "units");
  mkdirSync2(unitsDir, { recursive: true });
  const { repos } = readManifest(dataDir);
  removeStalePools(unitsDir, repos);
  const wanted = values.only ? new Set(values.only.split(",")) : null;
  let bytes = 0;
  for (const repo of repos.filter((entry) => !wanted || wanted.has(entry.slug))) {
    const { units: scored, thirdParty } = repoUnits(repo, join9(cacheDir, slugFile(repo.slug)), scoring);
    const pool = poolOf(repo, scored, sample);
    const body = pool.map((unit) => JSON.stringify(unit)).join("\n") + "\n";
    writeFileSync2(join9(unitsDir, `${slugFile(repo.slug)}.jsonl`), body);
    bytes += Buffer.byteLength(body);
    say(`  ${repo.slug}: ${scored.length} eligible, ${pool.length} kept; ${thirdParty.length} files under other holders left out
`);
    for (const path of thirdParty.slice(0, 5)) say(`      ${path}
`);
  }
  say(`units: ${unitsDir} (${(bytes / 1e6).toFixed(1)} MB)
`);
  return 0;
}
function cmdCorpus(args) {
  const [sub, ...rest] = args;
  const command = sub ? COMMANDS2[sub] : void 0;
  if (!command) {
    process.stderr.write(USAGE2);
    return 1;
  }
  const { values } = parseArgs2({ args: rest, allowPositionals: true, options: FLAGS });
  return command(values);
}
var USAGE2, FLAGS, AI_HINTS, NOTICE_HEADER, COMMANDS2;
var init_corpus_cli = __esm({
  "src/study/corpus-cli.ts"() {
    "use strict";
    init_features();
    init_weights();
    init_model();
    init_score();
    init_corpus();
    USAGE2 = `skimlint corpus: build the open-source snippet pool and the shipped model

Usage:
  skimlint corpus fetch   [--only owner/name,...]   clone each repo at its pinned sha, read its licence,
                                                     write data/corpus/manifest.json and NOTICE
  skimlint corpus model   [--out FILE]              fit norms on the clones, write the default model
  skimlint corpus extract [--only owner/name,...] [--model FILE] [--max N] [--seed S]
                                                     write data/corpus/units/<owner>__<repo>.jsonl; with --only,
                                                     only those repos' files are written, the rest are kept

Options:
  --cache DIR   where the clones live (default: .cache/corpus)
  --data DIR    where the pool is written (default: data/corpus)
  --out FILE    model file (default: packages/core/models/default.json)
  --model FILE  model used to rank units inside a repo (default: the shipped model)
  --max N       units kept per repo (default: 250)
  --seed S      sampling seed (default: skimlint-corpus-v1)

Run them in this order: fetch, model, extract (extract ranks units with the model).
`;
    FLAGS = {
      cache: { type: "string", default: ".cache/corpus" },
      data: { type: "string", default: "data/corpus" },
      only: { type: "string" },
      out: { type: "string", default: DEFAULT_MODEL },
      model: { type: "string", default: DEFAULT_MODEL },
      max: { type: "string", default: "250" },
      seed: { type: "string", default: "skimlint-corpus-v1" }
    };
    AI_HINTS = ["CLAUDE.md", "AGENTS.md", "GEMINI.md", ".cursorrules", ".cursor", ".github/copilot-instructions.md"];
    NOTICE_HEADER = `The snippets in data/corpus/units/ are excerpts of the open-source projects below, each taken at the
commit given and used under that project's licence, reproduced here. They are not covered by
skimlint's own licence.
`;
    COMMANDS2 = { fetch: cmdFetch, model: cmdModel, extract: cmdExtract };
  }
});

// src/cli.ts
import { execFileSync as execFileSync4 } from "node:child_process";
import { existsSync as existsSync8, mkdirSync as mkdirSync3, readFileSync as readFileSync14, writeFileSync as writeFileSync3 } from "node:fs";
import { dirname as dirname6, join as join10, relative as relative5, resolve as resolve6 } from "node:path";
import { parseArgs as parseArgs3 } from "node:util";

// src/agent/feedback.ts
import { execFileSync as execFileSync2 } from "node:child_process";
import { readFileSync as readFileSync5, realpathSync } from "node:fs";
import { dirname as dirname2, relative as relative3 } from "node:path";

// src/check/check.ts
init_model();
init_units();
init_scan();
init_walk();
import { execFileSync } from "node:child_process";
import { existsSync as existsSync3, readFileSync as readFileSync4, statSync as statSync3 } from "node:fs";
import { extname as extname3, join as join4, relative as relative2, resolve as resolve3 } from "node:path";
function unitKeys(lines, units) {
  const seen = /* @__PURE__ */ new Map();
  return units.map((u) => {
    const header = (lines[u.start] ?? "").trim();
    const n = seen.get(header) ?? 0;
    seen.set(header, n + 1);
    return { header, key: `${header}#${n}` };
  });
}
function scoreFile(abs, rel, model, text = readFileSync4(abs, "utf8")) {
  const res = scoreText(text, { segment: DEFAULT_SEGMENT, viewport: model.viewport, specs: specsOf(model), norms: model.norms });
  if (res.skipped) return null;
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const keys = unitKeys(lines, res.units);
  const units = res.units.map((u, i) => ({ ...u, ...keys[i], percentile: percentileOf(model, u.badness) }));
  return { path: rel, burden: units.filter((u) => u.kind === "code").reduce((s, u) => s + Math.max(0, u.badness), 0), units };
}
function toBaselineEntry(f) {
  return {
    burden: Math.round(f.burden * 1e4) / 1e4,
    units: Object.fromEntries(f.units.filter((u) => u.kind === "code" && u.badness > 0).map((u) => [u.key, Math.round(u.badness * 1e4) / 1e4]))
  };
}
var SOURCE_WALK = { extensions: DEFAULT_EXTENSIONS, ignore: [], templates: false };
function isCheckable(path) {
  const known2 = DEFAULT_EXTENSIONS.includes(extname3(path).slice(1).toLowerCase());
  return known2 && !TEMPLATE.test(path) && existsSync3(path);
}
function gitLines(root, args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
}
function changedFiles(root, base) {
  const changed = /* @__PURE__ */ new Set([
    ...gitLines(root, ["diff", "--name-only", "--diff-filter=ACMR", base]),
    ...gitLines(root, ["ls-files", "--others", "--exclude-standard"])
  ]);
  return [...changed].map((path) => join4(root, path)).filter(isCheckable);
}
function filesInScope(root, paths, changedBase) {
  if (changedBase !== null) return changedFiles(root, changedBase);
  const files = [];
  for (const path of paths.length ? paths : ["."]) {
    const abs = resolve3(root, path);
    if (statSync3(abs).isDirectory()) files.push(...walk(abs, SOURCE_WALK));
    else if (isCheckable(abs)) files.push(abs);
  }
  return files;
}
function regressionFinding(rel, file, base, slack) {
  const before = (unit) => base.units[unit.key] ?? 0;
  const worse = file.units.filter((unit) => unit.kind === "code" && unit.badness > before(unit) + slack).sort((left, right) => right.badness - before(right) - (left.badness - before(left)));
  const changes = worse.slice(0, 3).map((unit) => {
    return `${unit.header.slice(0, 60)} (${before(unit).toFixed(2)} \u2192 ${unit.badness.toFixed(2)})`;
  });
  const detail = worse.length ? `; worse: ${changes.join("; ")}` : "";
  return {
    path: rel,
    kind: "regression",
    level: "error",
    message: `shape burden ${base.burden.toFixed(2)} \u2192 ${file.burden.toFixed(2)}${detail}`,
    startLine: worse[0] ? worse[0].start + 1 : void 0,
    endLine: worse[0]?.end
  };
}
function hotspotLevel(badness, model, isNew) {
  if (badness >= model.thresholds.warning) return isNew ? "error" : "warning";
  return "note";
}
function hotspotMessage(unit) {
  const shape = `shape ${unit.shape.toFixed(2)} \xD7 ${unit.exposure.toFixed(2)}`;
  const score2 = `badness ${unit.badness.toFixed(2)} (p${unit.percentile.toFixed(1)}; ${shape})`;
  const drivers = unit.drivers.map((driver) => driver.key).join(", ");
  return `${unit.header.slice(0, 80)}: ${score2} [${drivers}]`;
}
function hotspotFindings(rel, file, model, isNew) {
  const findings = [];
  for (const unit of file.units) {
    if (unit.kind !== "code" || unit.badness < model.thresholds.info) continue;
    const level = hotspotLevel(unit.badness, model, isNew);
    findings.push({
      path: rel,
      kind: isNew && level === "error" ? "new-file" : "hotspot",
      level,
      message: hotspotMessage(unit),
      startLine: unit.start + 1,
      endLine: unit.end
    });
  }
  return findings;
}
function ratchetSlack(model) {
  return 0.25 * model.thresholds.info;
}
function check(root, files, model, baseline, tolerance) {
  const findings = [];
  const improved = [];
  let scored = 0;
  for (const abs of files) {
    const rel = relative2(root, abs);
    const file = scoreFile(abs, rel, model);
    if (!file) continue;
    scored++;
    const base = baseline?.files[rel];
    if (base) {
      const slack = ratchetSlack(model);
      const limit = base.burden * (1 + tolerance) + slack;
      if (file.burden > limit) findings.push(regressionFinding(rel, file, base, slack));
      else if (file.burden < base.burden - slack) improved.push(file);
    }
    findings.push(...hotspotFindings(rel, file, model, !base));
  }
  return { files: scored, findings, improved, failed: findings.some((finding) => finding.level === "error") };
}
function toSarif(r) {
  return {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        tool: { driver: { name: "skimlint", informationUri: "https://github.com/", rules: [
          { id: "regression", shortDescription: { text: "A file got harder to scan than its baseline" } },
          { id: "new-file", shortDescription: { text: "A new file has a unit above the warning threshold" } },
          { id: "hotspot", shortDescription: { text: "A unit is among the hardest to scan in the corpus" } }
        ] } },
        results: r.findings.map((f) => ({
          ruleId: f.kind,
          level: f.level,
          message: { text: f.message },
          locations: [{ physicalLocation: { artifactLocation: { uri: f.path }, region: f.startLine ? { startLine: f.startLine, endLine: f.endLine ?? f.startLine } : void 0 } }]
        }))
      }
    ]
  };
}

// src/lsp/explain.ts
init_features();
var pct = (x2) => `${Math.round(100 * x2)}%`;
function isWorthMentioning(key, f) {
  switch (key) {
    case "cascade_run_max":
    case "chain_run_max":
      return f[key] >= 3;
    case "inline_ternary_max":
      return f[key] >= 2;
    case "inline_nesting_max":
      return f[key] >= 4;
    case "overblank":
      return f[key] >= 0.4;
    default:
      return true;
  }
}
function typical(key, norms) {
  if (key === "overflow_rows") return `typical function: ${Math.round(norms.lines?.median ?? 0)} lines`;
  const median3 = norms[key]?.median;
  if (median3 === void 0) return "";
  const shares = ["monolith_share", "overblank", "blank_ratio", "deep_share", "symbol_ratio", "long_share", "short_word_share", "long_word_share", "repeat_share", "prefix_share", "shape_entropy", "comment_share"];
  if (shares.includes(key)) return `typical ${pct(median3)}`;
  return `typical ${Number.isInteger(median3) ? median3 : median3.toFixed(1)}`;
}
var EXPLAINERS = {
  para_max: (unit) => `a ${unit.para_max}-line block without a blank line`,
  para_p50: (unit) => `long paragraphs (median ${Math.round(unit.para_p50)} lines)`,
  monolith_share: (unit) => `${pct(unit.monolith_share)} of it is one block`,
  overblank: (unit) => `scattered blank lines (${pct(unit.overblank)} one-line paragraphs)`,
  blank_ratio: (unit) => `${pct(unit.blank_ratio)} blank lines`,
  depth_max: (unit) => `nesting ${Math.round(unit.depth_max)} levels deep`,
  depth_mean: (unit) => `deep on average (level ${unit.depth_mean.toFixed(1)})`,
  jaggedness: () => `zig-zag indentation`,
  deep_share: (unit) => `${pct(unit.deep_share)} of lines at level 4+`,
  ink_p90: (unit) => `dense lines (${Math.round(unit.ink_p90)} characters of ink)`,
  runs_p90: () => `busy lines (many symbol/word switches)`,
  symbol_ratio: (unit) => `symbol-heavy (${pct(unit.symbol_ratio)} symbols)`,
  inline_nesting_max: (unit) => `${unit.inline_nesting_max} brackets nested on one line`,
  len_p95: (unit) => `long lines (${Math.round(unit.len_p95)} columns)`,
  len_std: () => `ragged line lengths`,
  long_share: (unit, screen) => `${pct(unit.long_share)} of lines wider than ${screen.cols} columns`,
  overflow_rows: (unit, screen) => `${unit.lines} lines; the screen shows ${screen.rows}`,
  cascade_run_max: (unit) => `a ${unit.cascade_run_max}-line ternary/boolean ladder`,
  chain_run_max: (unit) => `a ${unit.chain_run_max}-line method chain`,
  inline_ternary_max: (unit) => `${unit.inline_ternary_max} ternaries on one line`,
  logic_per_line: (unit) => `packed logic (${unit.logic_per_line.toFixed(1)} && || ?? ? per line)`,
  shape_entropy: () => `irregular lines (no repeating pattern)`,
  short_word_share: (unit) => `short names (${pct(unit.short_word_share)} of names \u2264 2 letters)`,
  vocab_richness: (unit) => `many different names in play (${unit.vocabulary})`,
  name_len_mean: (unit) => `long names (mean ${unit.name_len_mean.toFixed(0)} letters)`
};
function explain(key, features, viewport) {
  if (Object.hasOwn(EXPLAINERS, key)) return EXPLAINERS[key](features, viewport);
  return FEATURES.find((feature) => feature.key === key)?.label ?? key;
}

// src/agent/feedback.ts
init_model();
var HINTS = {
  para_max: "split the long block into steps separated by blank lines, or extract named helpers",
  para_p50: "break long paragraphs into smaller steps, one idea each",
  monolith_share: "separate the logical steps with blank lines or extract them into helpers",
  overblank: "remove blank lines between closely related one-liners; keep blank lines only between steps",
  blank_ratio: "remove blank lines that do not separate steps",
  depth_max: "flatten nesting with guard clauses / early returns, or extract the inner block",
  depth_mean: "flatten nesting with guard clauses / early returns, or extract the inner block",
  jaggedness: "reduce in-and-out indentation: early returns, extract nested blocks",
  deep_share: "extract deeply nested blocks into well-named functions",
  ink_p90: "make dense lines lighter: one operation per line, name intermediate values",
  runs_p90: "split busy lines; name intermediate values",
  symbol_ratio: "reduce symbol-heavy expressions; name intermediate values",
  inline_nesting_max: "unnest call chains like f(g(h(x))): assign intermediate results to named variables",
  len_p95: "wrap long lines to fit the viewport width",
  len_std: "even out line lengths: wrap long lines, keep a calm right edge",
  long_share: "wrap lines to fit the viewport width (break arguments, conditions and chains onto lines)",
  overflow_rows: "make the function fit one screen: extract steps into named helpers",
  cascade_run_max: "replace the ternary/boolean ladder with if / else-if, a lookup map, or named booleans",
  chain_run_max: "break the long chain into named intermediate steps",
  inline_ternary_max: "replace nested inline ternaries with if / else-if or a lookup map",
  logic_per_line: "name the conditions: assign parts of && / || / ?? expressions to well-named booleans",
  shape_entropy: "make the code more regular: group similar statements together and keep a consistent pattern",
  short_word_share: "use descriptive names instead of 1\u20132 letter abbreviations",
  vocab_richness: "reduce the number of things in play: extract a helper that owns part of the state",
  name_len_mean: "shorten overly long names where context makes them clear"
};
function describe(f, u, model, status, before) {
  const drivers = u.drivers.filter((d) => isWorthMentioning(d.key, u.features)).slice(0, 3);
  return {
    path: f.path,
    startLine: u.start + 1,
    endLine: u.end,
    header: u.header,
    badness: u.badness,
    percentile: percentileOf(model, u.badness),
    status,
    before,
    reasons: drivers.map((d) => `${explain(d.key, u.features, model.viewport)} (${typical(d.key, model.norms)})`),
    hints: [...new Set(drivers.map((d) => HINTS[d.key]).filter(Boolean))]
  };
}
var quantile2 = (model, q) => model.quantiles.find((x2) => x2.q === q)?.badness ?? model.thresholds.info;
function previousVersion(abs) {
  try {
    const real = realpathSync(abs);
    const root = realpathSync(execFileSync2("git", ["rev-parse", "--show-toplevel"], { cwd: dirname2(real), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim());
    return execFileSync2("git", ["show", `HEAD:${relative3(root, real)}`], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 32 * 1024 * 1024 });
  } catch {
    return null;
  }
}
function reviewEdit(abs, model, before, rel = abs) {
  const now = scoreFile(abs, rel, model);
  if (!now) return [];
  const previous = before === null ? null : scoreFile(abs, rel, model, before);
  const badnessBefore = new Map((previous?.units ?? []).map((unit) => [unit.key, unit.badness]));
  const findings = [];
  for (const unit of now.units) {
    if (unit.kind !== "code") continue;
    const finding = editFinding(now, unit, model, badnessBefore.get(unit.key));
    if (finding) findings.push(finding);
  }
  return findings.sort(worstFirst);
}
function editFinding(file, unit, model, was) {
  if (was === void 0) {
    const isHard = unit.badness >= model.thresholds.info;
    return isHard ? describe(file, unit, model, "new") : null;
  }
  const gotClearlyWorse = unit.badness - was >= 0.5 * model.thresholds.info;
  const isInWorstTenth = unit.badness >= quantile2(model, 0.9);
  return gotClearlyWorse && isInWorstTenth ? describe(file, unit, model, "worse", was) : null;
}
var worstFirst = (first, second) => second.badness - first.badness;
function explainFile(abs, model, rel, minPercentile = 95) {
  const f = scoreFile(abs, rel, model, readFileSync5(abs, "utf8"));
  if (!f) return [];
  return f.units.filter((u) => u.kind === "code" && percentileOf(model, u.badness) >= minPercentile).map((u) => describe(f, u, model, "existing")).sort((a, b) => b.badness - a.badness);
}
function formatFinding(x2) {
  const status = x2.status === "new" ? "new" : x2.status === "worse" ? `got worse: ${x2.before.toFixed(2)} \u2192 ${x2.badness.toFixed(2)}` : `badness ${x2.badness.toFixed(2)}`;
  const lines = [
    `- ${x2.path}:${x2.startLine}-${x2.endLine} \`${x2.header.slice(0, 90)}\` \u2014 harder to scan than ${x2.percentile.toFixed(1)}% of functions (${status})`,
    ...x2.reasons.map((r) => `    \xB7 ${r}`)
  ];
  if (x2.hints.length) lines.push(`    \u2192 ${x2.hints.join("; ")}`);
  return lines.join("\n");
}
function agentMessage(findings, model) {
  return [
    `skimlint: this edit left code that is hard for a human to scan (reader's viewport ${model.viewport.cols}\xD7${model.viewport.rows}):`,
    ...findings.map(formatFinding),
    "",
    "Refactor these functions for readability without changing behaviour (see the readable-code skill), then continue with the task.",
    "If a finding is not worth fixing here (generated code, a deliberate data table), say so briefly and continue."
  ].join("\n");
}

// src/calibrate/evaluate.ts
init_features();
init_grid();
init_score();
init_indent();
init_fit();
function recomputeFeatures(session, viewport) {
  const features = /* @__PURE__ */ new Map();
  for (const [id, unit] of Object.entries(session.units)) {
    const lines = buildGrid(unit.text).lines;
    features.set(id, computeFeatures(lines, lines[0]?.indent ?? 0, inferIndentUnit(lines), viewport));
  }
  return features;
}
function count(tally, key, hit) {
  const group = tally[key] ??= { n: 0, agree: 0 };
  group.n++;
  if (hit) group.agree++;
}
function median(values) {
  if (!values.length) return 0;
  return [...values].sort((x2, y) => x2 - y)[values.length >> 1];
}
function evaluateSet(ctx, name, specs) {
  const badness = /* @__PURE__ */ new Map();
  for (const [id, values] of ctx.features) {
    badness.set(id, score(zScores(values, ctx.norms), specs, values.lines).badness);
  }
  const row = { name, decisive: 0, agree: 0, byPurpose: {}, byView: {}, tieRatio: 0 };
  const decisiveGaps = [];
  const tieGaps = [];
  for (const item of ctx.session.items) {
    const crossRepo = ctx.session.units[item.a].root !== ctx.session.units[item.b].root;
    if (ctx.sameRepoOnly && crossRepo) continue;
    const choice = ctx.latest.get(item.id)?.choice;
    const delta = badness.get(item.b) - badness.get(item.a);
    if (choice === "same") tieGaps.push(Math.abs(delta));
    if (choice !== "a" && choice !== "b") continue;
    decisiveGaps.push(Math.abs(delta));
    const modelPrefersLeft = delta > 0;
    const modelPrefersRight = delta < 0;
    const hit = choice === "a" ? modelPrefersLeft : modelPrefersRight;
    row.decisive++;
    if (hit) row.agree++;
    count(row.byPurpose, item.purpose ?? "base", hit);
    count(row.byView, item.view, hit);
  }
  const decisiveMedian = median(decisiveGaps);
  row.tieRatio = decisiveMedian ? median(tieGaps) / decisiveMedian : 0;
  return row;
}
function evaluate(session, ratings, sets, norms, viewport, sameRepoOnly = false) {
  const ctx = {
    session,
    latest: latestChoices(ratings),
    features: recomputeFeatures(session, viewport),
    norms,
    sameRepoOnly
  };
  return Object.entries(sets).map(([name, specs]) => evaluateSet(ctx, name, specs));
}

// src/cli.ts
init_model();
init_fit();

// src/calibrate/sample2.ts
init_score();
init_sample();
var DEFAULT_COMPARE = {
  pairs: 50,
  disagreeShare: 0.6,
  minPercentile: 70,
  repeats: 6,
  squintShare: 0.2,
  minLines: 6,
  maxLines: 300,
  exclude: DEFAULT_SAMPLE.exclude,
  seed: 2,
  sameRepo: true
};
function medianMagnitude(values) {
  const sorted = [...values].map(Math.abs).sort((x2, y) => x2 - y);
  return sorted[Math.floor(sorted.length / 2)] || 1;
}
function setsDisagree(ctx, first, candidate) {
  const diffA = (candidate.badness - first.badness) / ctx.scaleA;
  const diffB = (ctx.badnessB.get(candidate.id) - ctx.badnessB.get(first.id)) / ctx.scaleB;
  const bothClear = Math.abs(diffA) > 0.15 && Math.abs(diffB) > 0.15;
  return Math.sign(diffA) !== Math.sign(diffB) && bothClear;
}
function fitsPurpose(ctx, first, candidate, purpose) {
  const sameUnit = candidate.id === first.id || candidate.abs === first.abs;
  if (sameUnit || !ctx.usage.isFree(candidate)) return false;
  const sameFamily = candidate.root === first.root && langGroup(candidate.ext) === langGroup(first.ext);
  if (ctx.opt.sameRepo && !sameFamily) return false;
  const ratio = candidate.features.lines / first.features.lines;
  if (ratio < 0.5 || ratio > 2) return false;
  if (purpose === "narrow") return Math.abs(candidate.percentile - first.percentile) <= 8;
  return setsDisagree(ctx, first, candidate);
}
function findPartner2(ctx, first, rootPool, purpose) {
  const searchPool = ctx.opt.sameRepo ? rootPool : ctx.pool;
  for (let attempt = 0; attempt < 300; attempt++) {
    const candidate = randomPick(ctx.random, searchPool);
    if (fitsPurpose(ctx, first, candidate, purpose)) return candidate;
  }
  return void 0;
}
function tryComparePair(ctx, id, purpose) {
  const { random } = ctx;
  const rootPool = ctx.byRoot.get(randomPick(random, ctx.roots));
  const first = randomPick(random, rootPool);
  if (!ctx.usage.isFree(first)) return void 0;
  const partner = findPartner2(ctx, first, rootPool, purpose);
  if (!partner) return void 0;
  ctx.usage.record(first, partner);
  const [left, right] = randomOrder(random, first, partner);
  const view = random() < ctx.opt.squintShare ? "squint" : "normal";
  const sameLang = langGroup(first.ext) === langGroup(partner.ext);
  return {
    id,
    a: left.id,
    b: right.id,
    view,
    kind: sameLang ? "same-lang" : "cross-lang",
    gap: "narrow",
    size: "matched",
    purpose
  };
}
function sampleComparePairs(ctx) {
  const { pairs } = ctx.opt;
  const disagreeCount = Math.round(pairs * ctx.opt.disagreeShare);
  const items = [];
  for (let attempt = 0; items.length < pairs && attempt < pairs * 200; attempt++) {
    const purpose = items.length < disagreeCount ? "disagree" : "narrow";
    const item = tryComparePair(ctx, `q${items.length + 1}`, purpose);
    if (item) items.push(item);
  }
  return items;
}
function insertRepeats2(random, items, count2) {
  const originals = [...items].sort(() => random() - 0.5).slice(0, count2);
  for (const item of originals) {
    const original = items.findIndex((other) => other.id === item.id);
    const earliest = Math.max(original + 15, Math.floor(items.length * 0.6));
    const at = Math.min(items.length, earliest + Math.floor(random() * 5));
    items.splice(at, 0, mirroredRepeat(item, "r", "same-view"));
  }
}
function compareContext(scan2, specsB, opt) {
  const pool = scan2.units.filter((unit) => {
    const lines = unit.features.lines;
    const inRange = lines >= opt.minLines && lines <= opt.maxLines;
    return unit.percentile >= opt.minPercentile && inRange && !opt.exclude.test(unit.path);
  });
  const badnessB = new Map(pool.map((unit) => [unit.id, score(unit.z, specsB, unit.features.lines).badness]));
  const byRoot = groupByRoot(pool);
  return {
    random: rng(opt.seed),
    opt,
    pool,
    byRoot,
    roots: [...byRoot.keys()],
    usage: new UnitUsage(),
    badnessB,
    scaleA: medianMagnitude(pool.map((unit) => unit.badness)),
    scaleB: medianMagnitude([...badnessB.values()])
  };
}
function sampleCompare(scan2, specsB, opt = DEFAULT_COMPARE) {
  const ctx = compareContext(scan2, specsB, opt);
  const items = sampleComparePairs(ctx);
  shuffleInPlace(ctx.random, items);
  insertRepeats2(ctx.random, items, opt.repeats);
  return {
    version: 1,
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    seed: opt.seed,
    roots: scan2.meta.roots,
    norms: scan2.norms,
    units: snapshotUnits(ctx.usage.chosen),
    items
  };
}

// src/cli.ts
init_config();
init_weights();

// src/calibrate/model.ts
init_features();
import { readFileSync as readFileSync7 } from "node:fs";
function loadModel2(file) {
  const m = JSON.parse(readFileSync7(file, "utf8"));
  if (m.version !== 1) throw new Error(`unsupported model version ${m.version}`);
  return m;
}
function specsFromModel(m) {
  return FEATURES.map((f) => ({ ...f, weight: m.weights[f.key] ?? 0 }));
}

// src/cli.ts
init_sample();
init_session();

// src/report/html.ts
init_classes();
init_grid();
init_features();
init_context();
import { readFileSync as readFileSync9 } from "node:fs";

// src/report/svg.ts
init_classes();
var DEFAULT_THUMB = { cellW: 2, cellH: 4, maxCols: 140, maxRows: 240 };
var round2 = (value) => Math.round(value * 100) / 100;
function barShape(opt) {
  if (!opt.barRatio) return { height: opt.cellH - 1, offset: 0 };
  const height = opt.cellH * opt.barRatio;
  return { height, offset: (opt.cellH - height) / 2 };
}
function runEnd(line, start, limit) {
  let end = start + 1;
  while (end < limit && line.cls[end] === line.cls[start] && line.text[end] !== " ") end++;
  return end;
}
function rowBars(line, row, opt, bar, paths) {
  const limit = Math.min(line.text.length, opt.maxCols);
  let inkEnd = 0;
  let start = 0;
  while (start < limit) {
    const cls = line.cls[start];
    if (cls === Cls.Space || line.text[start] === " ") {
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
function classPathElement(classPaths, cls) {
  if (!classPaths.length) return "";
  return `<path class="c${cls}" d="${classPaths.join("")}"/>`;
}
function thumbnail(lines, opt = DEFAULT_THUMB) {
  const rows = lines.slice(0, opt.maxRows);
  const bar = barShape(opt);
  const paths = [[], [], [], [], [], [], []];
  let widest = 0;
  rows.forEach((line, row) => {
    widest = Math.max(widest, rowBars(line, row, opt, bar, paths));
  });
  const width = Math.ceil(Math.max(40, widest) * opt.cellW);
  const height = Math.ceil(Math.max(1, rows.length) * opt.cellH);
  const body = paths.map(classPathElement).join("");
  const truncated = lines.length > rows.length;
  const title = truncated ? `<title>first ${rows.length} of ${lines.length} lines</title>` : "";
  const size = `viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"`;
  return `<svg class="thumb" ${size} xmlns="http://www.w3.org/2000/svg">${title}${body}</svg>`;
}

// src/report/html.ts
var LABEL = Object.fromEntries(FEATURES.map((f) => [f.key, f.label]));
var esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
var fmt = (n, d = 2) => Number.isInteger(n) ? String(n) : n.toFixed(d);
function lineHtml(line) {
  let html = "";
  let start = 0;
  while (start < line.text.length) {
    const cls = line.cls[start];
    let end = start + 1;
    while (end < line.text.length && line.cls[end] === cls) end++;
    const text = esc(line.text.slice(start, end));
    html += cls === Cls.Space ? text : `<span class="t${cls}">${text}</span>`;
    start = end;
  }
  return html;
}
function codeView(lines, firstLine) {
  return lines.map((line, i) => `<span class="ln">${firstLine + i}</span>${lineHtml(line)}`).join("\n");
}
function unitLines(u, cache) {
  let lines = cache.get(u.abs);
  if (!lines) {
    lines = buildGrid(readFileSync9(u.abs, "utf8")).lines;
    cache.set(u.abs, lines);
  }
  return lines.slice(u.startLine - 1, u.endLine);
}
function card(u, rank, cache) {
  const lines = unitLines(u, cache);
  const drivers = u.drivers.map((d) => `<span class="chip" title="${esc(LABEL[d.key] ?? d.key)}">${esc(d.key)} <b>${d.z >= 0 ? "+" : ""}${fmt(d.z, 1)}\u03C3</b></span>`).join("");
  const feats = FEATURES.map(
    (f) => `<tr><td>${esc(f.key)}</td><td>${fmt(u.features[f.key] ?? 0)}</td><td>${fmt(u.z[f.key] ?? 0, 1)}</td><td>${esc(f.label)}</td></tr>`
  ).join("");
  return `<article class="card">
  <header>
    <span class="rank">#${rank}</span>
    <span class="bad">${fmt(u.badness)}</span>
    <span class="pct" title="shape (per-line look) \xD7 exposure (log of size)">= ${fmt(u.shape)} \xD7 ${fmt(u.exposure)}</span>
    <span class="pct">p${Math.round(u.percentile)}</span>
    <span class="loc" title="${esc(u.abs)}">${esc(u.root)}/${esc(u.path)}<span class="range">:${u.startLine}\u2013${u.endLine}</span></span>
    <span class="size">${u.features.lines} lines</span>
  </header>
  <div class="drivers">${drivers || '<span class="muted">no feature above the median</span>'}</div>
  <div class="thumbwrap">${thumbnail(lines)}</div>
  <details><summary>code</summary><pre class="code">${codeView(lines, u.startLine)}</pre></details>
  <details><summary>all features</summary><table class="feat"><thead><tr><th>feature</th><th>value</th><th>z</th><th></th></tr></thead><tbody>${feats}</tbody></table></details>
</article>`;
}
function badnessGroups(result) {
  const groups = /* @__PURE__ */ new Map();
  for (const unit of result.units) {
    for (const key of [`${unit.root}`, `.${unit.ext}`]) {
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(unit.badness);
    }
  }
  return [...groups];
}
function reposFirstThenLargest([firstKey, first], [secondKey, second]) {
  const firstIsExt = firstKey.startsWith(".");
  const secondIsExt = secondKey.startsWith(".");
  if (firstIsExt === secondIsExt) return second.length - first.length;
  return firstIsExt ? 1 : -1;
}
function breakdownRow([key, badness]) {
  const median3 = fmt(quantile(badness, 0.5));
  const p90 = fmt(quantile(badness, 0.9));
  const max = fmt(Math.max(...badness));
  return `<tr><td>${esc(key)}</td><td>${badness.length}</td><td>${median3}</td><td>${p90}</td><td>${max}</td></tr>`;
}
function breakdown(result) {
  const rows = badnessGroups(result).sort(reposFirstThenLargest).map(breakdownRow).join("");
  const head = "<tr><th>repo / extension</th><th>units</th><th>median</th><th>p90</th><th>max</th></tr>";
  return `<table class="grid"><thead>${head}</thead><tbody>${rows}</tbody></table>`;
}
function renderReport(r, opt = { top: 50, best: 12 }) {
  const cache = /* @__PURE__ */ new Map();
  const worst2 = r.units.slice(0, opt.top).map((u, i) => card(u, i + 1, cache)).join("\n");
  const best = r.units.slice(-opt.best).reverse().map((u, i) => card(u, r.units.length - i, cache)).join("\n");
  const files = r.files.slice(0, 30).map(
    (f, i) => `<tr><td>${i + 1}</td><td>${fmt(f.badness)}</td><td>p${Math.round(f.percentile)}</td><td class="loc">${esc(f.root)}/${esc(f.path)}</td><td>${f.lines}</td><td>${f.units}</td></tr>`
  ).join("");
  const rank = new Map(r.units.map((u, i) => [u.id, i + 1]));
  const roots = [...new Set(r.units.map((u) => u.root))];
  const perRepo = roots.map((root) => {
    const top = r.units.filter((u) => u.root === root).slice(0, 5);
    return `<h3>${esc(root)}</h3><div class="cards">${top.map((u) => card(u, rank.get(u.id) ?? 0, cache)).join("\n")}</div>`;
  }).join("\n");
  const data = r.data.slice(0, 20).map(
    (u) => `<tr><td>${u.features.lines}</td><td>${fmt(u.features.comma_end_share ?? 0)}</td><td>${fmt(u.features.literal_share ?? 0)}</td><td class="loc">${esc(u.root)}/${esc(u.path)}:${u.startLine}\u2013${u.endLine}</td></tr>`
  ).join("");
  const legend = ["word", "digit", "symbol", "bracket", "string", "comment"].map((n, i) => `<span class="key"><svg width="18" height="8"><rect class="c${i + 1}" width="18" height="8"/></svg>${n}</span>`).join("");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>skimlint report</title>
<style>
:root {
  --bg: #f7f7f5; --panel: #ffffff; --ink: #1d1d1f; --muted: #6b6b70; --line: #e3e3e0; --accent: #c2410c;
  --word: #4b5563; --digit: #d97706; --symbol: #7c3aed; --bracket: #0d9488; --string: #16a34a; --comment: #a3a3a3;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --bg: #141416; --panel: #1c1c1f; --ink: #ececee; --muted: #9a9aa2; --line: #2c2c31; --accent: #fb923c;
    --word: #b8bcc6; --digit: #fbbf24; --symbol: #a78bfa; --bracket: #2dd4bf; --string: #4ade80; --comment: #5f5f66;
  }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 14px/1.5 ui-sans-serif, system-ui, -apple-system, sans-serif; }
main { max-width: 1280px; margin: 0 auto; padding: 24px 16px 64px; }
h1 { font-size: 22px; margin: 0 0 4px; }
h2 { font-size: 16px; margin: 32px 0 12px; }
h3 { font-size: 14px; margin: 20px 0 8px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.muted, .meta { color: var(--muted); }
.legend { display: flex; flex-wrap: wrap; gap: 12px; margin: 12px 0; }
.key { display: inline-flex; align-items: center; gap: 6px; color: var(--muted); }
.c1 { fill: var(--word); } .c2 { fill: var(--digit); } .c3 { fill: var(--symbol); }
.c4 { fill: var(--bracket); } .c5 { fill: var(--string); } .c6 { fill: var(--comment); }
.t1 { color: var(--word); } .t2 { color: var(--digit); } .t3 { color: var(--symbol); }
.t4 { color: var(--bracket); } .t5 { color: var(--string); } .t6 { color: var(--comment); font-style: italic; }
table { border-collapse: collapse; width: 100%; }
th, td { text-align: left; padding: 4px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
th { color: var(--muted); font-weight: 500; }
.tablewrap { overflow-x: auto; background: var(--panel); border: 1px solid var(--line); border-radius: 8px; }
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 12px; }
.card { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 12px; min-width: 0; }
.card header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; }
.rank { color: var(--muted); }
.bad { font-weight: 700; color: var(--accent); }
.pct, .size { color: var(--muted); font-size: 12px; }
.loc { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; word-break: break-all; flex-basis: 100%; }
.range { color: var(--muted); }
.drivers { display: flex; flex-wrap: wrap; gap: 4px; margin: 8px 0; }
.chip { font-size: 11px; border: 1px solid var(--line); border-radius: 999px; padding: 1px 8px; color: var(--muted); }
.chip b { color: var(--ink); font-weight: 600; }
.thumbwrap { overflow: auto; max-height: 520px; padding: 4px 0; }
.thumb { display: block; }
details { margin-top: 6px; }
summary { cursor: pointer; color: var(--muted); font-size: 12px; }
pre.code { font: 11px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace; overflow: auto; max-height: 480px; background: var(--bg); padding: 8px; border-radius: 6px; }
.ln { display: inline-block; width: 4ch; margin-right: 1ch; color: var(--comment); text-align: right; user-select: none; }
table.feat { font-size: 12px; }
</style>
</head>
<body>
<main>
  <h1>skimlint report</h1>
  <div class="meta">${r.meta.files} files \xB7 ${r.meta.units} code units \xB7 ${r.meta.dataUnits} data units \xB7 ${r.meta.skipped.length} skipped \xB7 ${(r.meta.millis / 1e3).toFixed(1)}s \xB7 ${esc(r.meta.createdAt)}</div>
  <div class="meta">${r.meta.roots.map(esc).join(" \xB7 ")}</div>
  <p class="muted">Pre-calibration: equal hand-set weights, features normalised against this scan. Badness is relative to this corpus (0 \u2248 typical, higher is worse); the percentile is the unit's rank among all units.</p>
  <div class="legend">${legend}</div>

  <h2>By repo and extension</h2>
  <div class="tablewrap">${breakdown(r)}</div>

  <h2>Worst ${opt.top} units</h2>
  <div class="cards">${worst2}</div>

  <h2>Worst 5 per repo</h2>
  ${perRepo}

  <h2>Worst files</h2>
  <div class="tablewrap"><table><thead><tr><th>#</th><th>badness</th><th>pct</th><th>file</th><th>lines</th><th>units</th></tr></thead><tbody>${files}</tbody></table></div>

  <h2>Best ${opt.best} units (for contrast)</h2>
  <div class="cards">${best}</div>

  <h2>Largest data units (not ranked as code)</h2>
  <p class="muted">Units where comma-ended lines plus string/digit cells dominate: lists, maps, translations, fixtures.</p>
  <div class="tablewrap"><table><thead><tr><th>lines</th><th>comma-end</th><th>literal</th><th>unit</th></tr></thead><tbody>${data}</tbody></table></div>
</main>
</body>
</html>`;
}

// src/cli.ts
init_scan();
init_units();
var USAGE3 = `skimlint: score how code looks, for any language

Usage:
  skimlint init <path...> [scan options] [--out .skimlint/model.json]   freeze norms, weights, thresholds
  skimlint baseline [path...] [--model FILE] [--out .skimlint/baseline.json]
  skimlint check [path...] [--changed [--base REF]] [--model FILE] [--baseline FILE]
                  [--tolerance 0.05] [--format text|json|sarif] [--ratchet]
  skimlint explain <path...> [--min-percentile 95] [--top N] [--model FILE]   worst functions + how to fix them
  skimlint hook                       Claude Code PostToolUse hook (reads the hook JSON on stdin)
  skimlint scan <path...> [scan options] [--out DIR] [--top N]
  skimlint calibrate sample <path...> [scan options] [--dir DIR] [--pairs N] [--seed N] [--force]
  skimlint calibrate serve [--dir DIR] [--port N]
  skimlint calibrate fit [--dir DIR] [--model FILE]
  skimlint calibrate compare <path...> [scan options] [--dir DIR] [--against v2] [--pairs N] [--force]
  skimlint calibrate eval [--dir DIR] [--sets v1,v2] [--norms SESSION_JSON]
  skimlint study check|train|profile ...   vote checks, gated training, a voter's reading profile
  skimlint corpus fetch|extract|model ...  build the open-source snippet pool and the default model

Scan options:
  --ext LIST       file extensions to read (default: common source extensions)
  --ignore LIST    skip paths containing any of these substrings
  --min-lines N    smallest unit in lines (default: ${DEFAULT_SEGMENT.minLines})
  --templates      also read template files (.blade.php, .twig, .erb, \u2026); off by default
  --model FILE     score with a fitted model's weights and norms (scan only)
  --weights NAME   score with a named weight set: ${Object.keys(WEIGHT_SETS).join(", ")} (default ${DEFAULT_WEIGHTS})
  --viewport CxR   what fits on your screen, e.g. 110x45 (default: skimlint.config.json, else 100x50)

scan:
  --out DIR        where to write report.html and scan.json (default: ./skimlint-report)
  --top N          worst units shown in the report and printed (default: 50)

calibrate:
  --dir DIR        session folder (default: .corpus/calibration, gitignored: it holds sampled code)
  --pairs N        pairs to sample (default: ${DEFAULT_SAMPLE.pairs}, plus repeats)
  --port N         rating page port (default: 4747)
  --model FILE     where fit writes the model (default: calibration/model.json)
`;
var SCAN_FLAGS = {
  ext: { type: "string" },
  ignore: { type: "string" },
  "min-lines": { type: "string" },
  templates: { type: "boolean", default: false },
  model: { type: "string" },
  weights: { type: "string" },
  viewport: { type: "string" }
};
var CALIBRATION_DIR = { type: "string", default: ".corpus/calibration" };
var COMPARE_DIR = { type: "string", default: ".corpus/calibration-2" };
var SCAN_COMMAND_FLAGS = {
  ...SCAN_FLAGS,
  out: { type: "string", default: "skimlint-report" },
  top: { type: "string", default: "50" }
};
var SAMPLE_FLAGS = {
  ...SCAN_FLAGS,
  dir: CALIBRATION_DIR,
  pairs: { type: "string" },
  seed: { type: "string" },
  force: { type: "boolean", default: false }
};
var FIT_FLAGS = {
  dir: CALIBRATION_DIR,
  model: { type: "string", default: "calibration/model.json" }
};
var COMPARE_FLAGS = {
  ...SCAN_FLAGS,
  dir: COMPARE_DIR,
  against: { type: "string", default: "v1" },
  pairs: { type: "string" },
  seed: { type: "string" },
  force: { type: "boolean", default: false },
  replay: { type: "string" },
  "replay-n": { type: "string", default: "15" }
};
var EVAL_FLAGS = {
  dir: COMPARE_DIR,
  sets: { type: "string", default: "v1,v2" },
  norms: { type: "string" },
  viewport: { type: "string" },
  prev: { type: "string" },
  "all-pairs": { type: "boolean", default: false }
};
var BASELINE_FLAGS = {
  model: { type: "string" },
  out: { type: "string", default: ".skimlint/baseline.json" }
};
var CHECK_FLAGS = {
  model: { type: "string" },
  baseline: { type: "string", default: ".skimlint/baseline.json" },
  changed: { type: "boolean", default: false },
  base: { type: "string", default: "HEAD" },
  tolerance: { type: "string", default: "0.05" },
  format: { type: "string", default: "text" },
  ratchet: { type: "boolean", default: false }
};
var EXPLAIN_FLAGS = {
  model: { type: "string" },
  "min-percentile": { type: "string", default: "95" },
  top: { type: "string", default: "10" }
};
var LEVEL_ICON = { error: "\u2717", warning: "!", note: "\xB7" };
function listOption(value, fallback) {
  return value ? String(value).split(",") : fallback;
}
function optionalNumber(value, fallback) {
  return value ? Number(value) : fallback;
}
function scanOptions(values, withModel) {
  const minLines = values["min-lines"] ? Number(values["min-lines"]) : DEFAULT_SEGMENT.minLines;
  const viewport = values.viewport ? parseViewport(String(values.viewport)) : loadConfig().viewport;
  const options = {
    ...DEFAULT_SCAN,
    extensions: listOption(values.ext, DEFAULT_SCAN.extensions),
    ignore: listOption(values.ignore, []),
    templates: Boolean(values.templates),
    segment: { ...DEFAULT_SEGMENT, minLines },
    viewport
  };
  options.specs = specsFor(String(values.weights ?? DEFAULT_WEIGHTS));
  if (withModel && values.model) applyModel(options, String(values.model), Boolean(values.viewport));
  return options;
}
function applyModel(options, modelFile, viewportGiven) {
  const { version } = JSON.parse(readFileSync14(modelFile, "utf8"));
  if (version === 2) {
    const shapeModel = loadModel(modelFile);
    options.norms = shapeModel.norms;
    if (!viewportGiven) options.viewport = shapeModel.viewport;
    options.specs = specsOf(shapeModel);
    return;
  }
  const fittedModel = loadModel2(modelFile);
  options.norms = fittedModel.norms;
  options.specs = specsFromModel(fittedModel);
}
function out(s) {
  process.stdout.write(s);
}
function fail(message) {
  process.stderr.write(message);
  return 1;
}
function writeFileMakingDir(file, text) {
  mkdirSync3(dirname6(file), { recursive: true });
  writeFileSync3(file, text);
}
function modelFileFrom(model) {
  return model ? resolve6(model) : findModel(process.cwd());
}
function cmdScan(args) {
  const { values, positionals } = parseArgs3({ args, allowPositionals: true, options: SCAN_COMMAND_FLAGS });
  if (positionals.length === 0) return fail(USAGE3);
  const top = Number(values.top);
  const result = scanPaths(positionals, scanOptions(values, true));
  const reportDir = resolve6(values.out);
  writeScanFiles(reportDir, result, top);
  out(scanSummary(result.meta, values.model));
  printWorstUnits(result.units.slice(0, Math.min(top, 15)));
  out(`
report: ${join10(reportDir, "report.html")}
`);
  return 0;
}
function writeScanFiles(reportDir, result, top) {
  const round = (_key, value) => {
    const isFraction = typeof value === "number" && !Number.isInteger(value);
    return isFraction ? Math.round(value * 1e4) / 1e4 : value;
  };
  const slim = (unit) => ({ ...unit, z: void 0, abs: void 0 });
  const slimResult = { ...result, units: result.units.map(slim), data: result.data.map(slim) };
  mkdirSync3(reportDir, { recursive: true });
  writeFileSync3(join10(reportDir, "scan.json"), JSON.stringify(slimResult, round));
  writeFileSync3(join10(reportDir, "report.html"), renderReport(result, { top, best: 12 }));
}
function scanSummary(meta, model) {
  const counts = `${meta.files} files, ${meta.units} code units, ${meta.dataUnits} data units`;
  const seconds = (meta.millis / 1e3).toFixed(1);
  const modelNote = model ? ` (model ${model})` : "";
  return `${counts}, ${meta.skipped.length} skipped, ${seconds}s${modelNote}

`;
}
function printWorstUnits(units) {
  for (const [i, unit] of units.entries()) {
    const rank = String(i + 1).padStart(3);
    const badness = unit.badness.toFixed(2).padStart(5);
    const location = `${unit.root}/${unit.path}:${unit.startLine}-${unit.endLine}`;
    const shape = `shape ${unit.shape.toFixed(2)} \xD7 ${unit.exposure.toFixed(2)}`;
    const why = unit.drivers.map((driver) => driver.key).join(", ");
    out(`${rank}  ${badness}  ${location}  (${shape}; ${unit.features.lines} lines; ${why})
`);
  }
}
function hasRatings(ratingsFile) {
  return existsSync8(ratingsFile) && readRatings(ratingsFile).length > 0;
}
function readSession(file) {
  return JSON.parse(readFileSync14(file, "utf8"));
}
function saveSession(paths, session, force) {
  writeFileMakingDir(paths.session, JSON.stringify(session));
  if (force && existsSync8(paths.ratings)) writeFileSync3(paths.ratings, "");
}
function sessionCounts(session, pairCount) {
  const total = session.items.length;
  const units = Object.keys(session.units).length;
  return `session: ${total} items (${pairCount} pairs + ${total - pairCount} repeats) over ${units} units
`;
}
function cmdSample(args) {
  const { values, positionals } = parseArgs3({ args, allowPositionals: true, options: SAMPLE_FLAGS });
  if (positionals.length === 0) return fail(USAGE3);
  const paths = sessionPaths(resolve6(values.dir));
  if (hasRatings(paths.ratings) && !values.force) {
    const why = "pass --force to start a new session (the old ratings would no longer match)";
    return fail(`${paths.ratings} already has ratings; ${why}.
`);
  }
  const scan2 = scanPaths(positionals, scanOptions(values, false));
  const session = sampleSession(scan2, {
    ...DEFAULT_SAMPLE,
    pairs: optionalNumber(values.pairs, DEFAULT_SAMPLE.pairs),
    seed: optionalNumber(values.seed, DEFAULT_SAMPLE.seed)
  });
  saveSession(paths, session, values.force);
  printSampleSummary(session);
  out(`written: ${paths.session}
next: skimlint calibrate serve
`);
  return 0;
}
function printSampleSummary(session) {
  const pairs = session.items.filter((item) => !item.repeatOf);
  const count2 = (matches) => pairs.filter(matches).length;
  const views = ["normal", "squint", "blur"].map((view) => `${view} ${count2((item) => item.view === view)}`);
  const crossLanguage = count2((item) => item.kind === "cross-lang");
  const wideGap = count2((item) => item.gap === "wide");
  const sizeFree = count2((item) => item.size === "free");
  const unitsPerRoot = {};
  for (const unit of Object.values(session.units)) {
    unitsPerRoot[unit.root] = (unitsPerRoot[unit.root] ?? 0) + 1;
  }
  const roots = Object.entries(unitsPerRoot).map(([root, units]) => `${root} ${units}`);
  out(sessionCounts(session, pairs.length));
  out(`  views: ${views.join(", ")}
`);
  out(`  cross-language ${crossLanguage}, wide gap ${wideGap}, size-free ${sizeFree}
`);
  out(`  units per repo: ${roots.join(", ")}
`);
}
async function cmdServe(args) {
  const { values } = parseArgs3({
    args,
    options: { dir: { type: "string", default: ".corpus/calibration" }, port: { type: "string", default: "4747" } }
  });
  const { serve: serve2 } = await Promise.resolve().then(() => (init_server(), server_exports));
  const url = await serve2(resolve6(values.dir), Number(values.port));
  out(`rating page: ${url}
ratings are saved as you go; stop with Ctrl+C and come back any time.
`);
  return new Promise(() => {
  });
}
function pct3(n) {
  return `${(100 * n).toFixed(0)}%`;
}
function cmdFit(args) {
  const { values } = parseArgs3({ args, options: FIT_FLAGS });
  const paths = sessionPaths(resolve6(values.dir));
  const report = fitSession(readSession(paths.session), readRatings(paths.ratings));
  const { fit } = report.model;
  if (fit.comparisons < 10) {
    return fail(`only ${fit.comparisons} usable comparisons; rate more pairs first.
`);
  }
  printAgreement(fit);
  printFitDiagnostics(report);
  printWeightChanges(report.table);
  const modelFile = resolve6(values.model);
  writeFileMakingDir(modelFile, JSON.stringify(report.model, null, 2) + "\n");
  out(`
model: ${modelFile}
use it: skimlint scan <paths> --model ${values.model}
`);
  return 0;
}
function agreementRatio(agreement) {
  return agreement.pairs ? `${agreement.agree}/${agreement.pairs}` : "n/a";
}
function printAgreement(fit) {
  out(`comparisons: ${fit.comparisons} (left/right choices; "same" and skips are not used)
`);
  out(`agreement with your choices:
`);
  out(`  hand weights (before):     ${pct3(fit.priorAccuracy)}
`);
  out(`  fitted, cross-validated:   ${pct3(fit.cvAccuracy)}   (\u03BB = ${fit.lambda}; the honest number)
`);
  out(`  fitted, on training pairs: ${pct3(fit.trainAccuracy)}
`);
  out(`  you vs yourself (repeats): ${agreementRatio(fit.selfConsistency)}   (the ceiling)
`);
  out(`  squint/blur vs normal:     ${agreementRatio(fit.crossView)}   (does the shape alone carry it?)
`);
}
function printFitDiagnostics(report) {
  out(`by view (fitted / hand):
`);
  for (const [view, stats] of Object.entries(report.byView)) {
    const fitted = pct3(stats.fitted / stats.n);
    const prior = pct3(stats.prior / stats.n);
    out(`  ${view.padEnd(7)} ${stats.n} pairs: ${fitted} / ${prior}
`);
  }
  const lambdas = report.lambdas.map((search) => `${search.lambda}\u2192${pct3(search.cv)}`);
  out(`\u03BB search (cv): ${lambdas.join("  ")}
`);
  if (Object.keys(report.missTags).length) {
    out(`tags on pairs the model gets wrong: ${JSON.stringify(report.missTags)}
`);
  }
}
function printWeightChanges(table) {
  const change = (row) => Math.abs(row.fitted - row.prior);
  const largestFirst = [...table].sort((left, right) => change(right) - change(left));
  out(`
weights (hand \u2192 fitted), largest change first:
`);
  for (const row of largestFirst) {
    const prior = row.prior.toFixed(3).padStart(7);
    const fitted = row.fitted.toFixed(3).padStart(7);
    out(`  ${row.key.padEnd(20)} ${prior} \u2192 ${fitted}
`);
  }
}
function cmdCompare(args) {
  const { values, positionals } = parseArgs3({ args, allowPositionals: true, options: COMPARE_FLAGS });
  if (positionals.length === 0) return fail(USAGE3);
  const paths = sessionPaths(resolve6(values.dir));
  if (hasRatings(paths.ratings) && !values.force) {
    return fail(`${paths.ratings} already has ratings; pass --force to start a new session.
`);
  }
  const options = scanOptions(values, true);
  const scan2 = scanPaths(positionals, options);
  const session = sampleCompare(scan2, specsFor(values.against), {
    ...DEFAULT_COMPARE,
    pairs: optionalNumber(values.pairs, DEFAULT_COMPARE.pairs),
    seed: optionalNumber(values.seed, DEFAULT_COMPARE.seed)
  });
  if (values.replay) addReplays(session, values.replay, Number(values["replay-n"]));
  saveSession(paths, session, values.force);
  const weightSets = `${values.weights ?? DEFAULT_WEIGHTS} vs ${values.against}`;
  printCompareSummary(session, values.replay, weightSets, options.viewport);
  out(`written: ${paths.session}
next: skimlint calibrate serve --dir ${values.dir}
`);
  return 0;
}
function addReplays(session, replayDir, limit) {
  const previousPaths = sessionPaths(resolve6(replayDir));
  const previous = readSession(previousPaths.session);
  const picked2 = decisivePairs(previous, readRatings(previousPaths.ratings)).slice(0, limit);
  picked2.forEach((item, index) => {
    session.units[item.a] ??= previous.units[item.a];
    session.units[item.b] ??= previous.units[item.b];
    const position = Math.floor((index + 0.5) / picked2.length * session.items.length);
    session.items.splice(position, 0, mirroredReplay(item));
  });
}
function decisivePairs(previous, ratings) {
  const latest = latestChoices(ratings);
  const isDecisive = (item) => !item.repeatOf && ["a", "b"].includes(latest.get(item.id)?.choice ?? "");
  const disagreeFirst = (item) => item.purpose === "disagree" ? 0 : 1;
  return previous.items.filter(isDecisive).sort((left, right) => disagreeFirst(left) - disagreeFirst(right));
}
function mirroredReplay(item) {
  return {
    ...item,
    id: `r-${item.id}`,
    a: item.b,
    b: item.a,
    view: "normal",
    purpose: "replay",
    replayOf: item.id,
    repeatOf: void 0,
    repeatKind: void 0
  };
}
function printCompareSummary(session, replayDir, weightSets, viewport) {
  const pairs = session.items.filter((item) => !item.repeatOf && item.purpose !== "replay");
  const replays = session.items.filter((item) => item.purpose === "replay").length;
  const count2 = (matches) => pairs.filter(matches).length;
  const disagree = count2((item) => item.purpose === "disagree");
  const narrow = count2((item) => item.purpose === "narrow");
  const squint = count2((item) => item.view === "squint");
  out(`  replays from ${replayDir ?? "-"}: ${replays}
`);
  out(sessionCounts(session, pairs.length));
  out(`  ${weightSets} disagree on ${disagree}, narrow ${narrow}; squint ${squint}; `);
  out(`viewport ${viewport.cols}x${viewport.rows}
`);
}
function cmdEval(args) {
  const { values } = parseArgs3({ args, options: EVAL_FLAGS });
  const paths = sessionPaths(resolve6(values.dir));
  const session = readSession(paths.session);
  const norms = values.norms ? readSession(values.norms).norms : session.norms;
  const viewport = values.viewport ? parseViewport(values.viewport) : loadConfig().viewport;
  const sets = Object.fromEntries(values.sets.split(",").map((name) => [name, specsFor(name)]));
  const sameRepoOnly = !values["all-pairs"];
  const rows = evaluate(session, readRatings(paths.ratings), sets, norms, viewport, sameRepoOnly);
  if (sameRepoOnly) out(`(same-repo pairs only; --all-pairs to include cross-repo)
`);
  for (const row of rows) out(evalRowLine(row));
  if (values.prev) printReplayConsistency(session, values.prev, paths.ratings);
  return 0;
}
function tallies(groups) {
  return Object.entries(groups).map(([key, tally]) => `${key} ${tally.agree}/${tally.n}`).join(", ");
}
function evalRowLine(row) {
  const score2 = `${row.agree}/${row.decisive} = ${pct3(row.agree / (row.decisive || 1))}`;
  const breakdown2 = `by purpose: ${tallies(row.byPurpose)}   by view: ${tallies(row.byView)}`;
  const ties2 = `tie closeness ${row.tieRatio.toFixed(2)} (lower is better)`;
  return `${row.name.padEnd(4)} ${score2}   ${breakdown2}   ${ties2}
`;
}
function printReplayConsistency(session, previousDir, ratingsFile) {
  const before = latestChoices(readRatings(sessionPaths(resolve6(previousDir)).ratings));
  const now = latestChoices(readRatings(ratingsFile));
  let rerated = 0;
  let same = 0;
  let toTie = 0;
  for (const item of session.items.filter((candidate) => candidate.replayOf)) {
    const earlier = before.get(item.replayOf)?.choice;
    const current = now.get(item.id)?.choice;
    const unrated = !earlier || !current || current === "skip";
    if (unrated) continue;
    rerated++;
    if (current === "same") toTie++;
    else if ((current === "a" ? "b" : "a") === earlier) same++;
  }
  const flipped = rerated - same - toTie;
  out(`replays: ${rerated} re-rated; same verdict ${same}, now "same" ${toTie}, flipped ${flipped}
`);
}
function cmdInit(args) {
  const { values, positionals } = parseArgs3({
    args,
    allowPositionals: true,
    options: { ...SCAN_FLAGS, out: { type: "string", default: ".skimlint/model.json" } }
  });
  if (positionals.length === 0) {
    process.stderr.write("skimlint init <path...>: the code the norms and thresholds are taken from (e.g. the repo itself)\n");
    return 1;
  }
  const opt = scanOptions(values, true);
  const scan2 = scanPaths(positionals, opt);
  const model = buildModel(scan2, String(values.weights ?? DEFAULT_WEIGHTS), opt.viewport);
  const file = resolve6(values.out);
  mkdirSync3(dirname6(file), { recursive: true });
  writeFileSync3(file, JSON.stringify(model, null, 1) + "\n");
  out(`model: ${file}
  weights ${model.weightsName}, viewport ${model.viewport.cols}x${model.viewport.rows}, from ${scan2.meta.files} files / ${scan2.meta.units} units
`);
  out(`  thresholds: info (p95) ${model.thresholds.info.toFixed(2)}, warning (p99) ${model.thresholds.warning.toFixed(2)}
`);
  return 0;
}
function repoRoot() {
  try {
    return execFileSync4("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return process.cwd();
  }
}
function cmdBaseline(args) {
  const { values, positionals } = parseArgs3({ args, allowPositionals: true, options: BASELINE_FLAGS });
  const root = repoRoot();
  const modelFile = modelFileFrom(values.model);
  const baseline = buildBaseline(root, filesInScope(root, positionals, null), loadModel(modelFile));
  const file = resolve6(values.out);
  writeFileMakingDir(file, JSON.stringify(baseline, null, 1) + "\n");
  const fileCount = Object.keys(baseline.files).length;
  out(`baseline: ${file} (${fileCount} files, model ${relative5(process.cwd(), modelFile)})
`);
  return 0;
}
function buildBaseline(root, files, model) {
  const createdAt = (/* @__PURE__ */ new Date()).toISOString();
  const baseline = { version: 1, createdAt, weightsName: model.weightsName, files: {} };
  for (const abs of files) {
    const rel = relative5(root, abs);
    const score2 = scoreFile(abs, rel, model);
    if (score2) baseline.files[rel] = toBaselineEntry(score2);
  }
  return baseline;
}
function cmdCheck(args) {
  const { values, positionals } = parseArgs3({ args, allowPositionals: true, options: CHECK_FLAGS });
  const root = repoRoot();
  const model = loadModel(modelFileFrom(values.model));
  const baselineFile = resolve6(values.baseline);
  const baseline = readBaseline(baselineFile);
  const files = filesInScope(root, positionals, values.changed ? values.base : null);
  const result = check(root, files, model, baseline, Number(values.tolerance));
  if (values.ratchet && baseline) ratchetBaseline(baselineFile, baseline, result.improved);
  if (values.format === "json") out(checkJson(result));
  else if (values.format === "sarif") out(JSON.stringify(toSarif(result), null, 1) + "\n");
  else printCheckText(result, baseline !== null, values.ratchet);
  return result.failed ? 1 : 0;
}
function readBaseline(file) {
  return existsSync8(file) ? JSON.parse(readFileSync14(file, "utf8")) : null;
}
function ratchetBaseline(baselineFile, baseline, improved) {
  if (improved.length === 0) return;
  for (const score2 of improved) baseline.files[score2.path] = toBaselineEntry(score2);
  writeFileSync3(baselineFile, JSON.stringify(baseline, null, 1) + "\n");
}
function checkJson(result) {
  const slimImproved = (key, value) => {
    if (key !== "improved") return value;
    return value.map((score2) => ({ path: score2.path, burden: score2.burden }));
  };
  return JSON.stringify(result, slimImproved, 1) + "\n";
}
function printCheckText(result, hasBaseline, ratchet) {
  for (const finding of result.findings.sort((left, right) => left.level.localeCompare(right.level))) {
    const line = finding.startLine ? `:${finding.startLine}` : "";
    out(`${LEVEL_ICON[finding.level]} ${finding.path}${line}  ${finding.message}
`);
  }
  const levelCount = (level) => {
    return result.findings.filter((finding) => finding.level === level).length;
  };
  const scope = hasBaseline ? "" : " (no baseline: new-file rules only)";
  const errors = levelCount("error");
  const warnings = levelCount("warning");
  const notes = levelCount("note");
  const counts = `${errors} errors, ${warnings} warnings, ${notes} notes`;
  out(`
${result.files} files checked${scope}; ${counts}`);
  out(`${improvedNote(result.improved.length, ratchet)}
`);
}
function improvedNote(improvedCount, ratchet) {
  if (improvedCount === 0) return "";
  const hint = ratchet ? " (baseline lowered)" : " (--ratchet to lower the baseline)";
  return `; ${improvedCount} improved${hint}`;
}
function cmdExplain(args) {
  const { values, positionals } = parseArgs3({ args, allowPositionals: true, options: EXPLAIN_FLAGS });
  const minPercentile = values["min-percentile"];
  const root = repoRoot();
  const model = loadModel(modelFileFrom(values.model));
  const files = filesInScope(root, positionals, null);
  const explain2 = (abs) => explainFile(abs, model, relative5(root, abs), Number(minPercentile));
  const findings = files.flatMap(explain2);
  findings.sort((left, right) => right.badness - left.badness);
  const worst2 = findings.slice(0, Number(values.top));
  const scope = `above the ${minPercentile}th percentile in ${files.length} file(s)`;
  if (worst2.length === 0) {
    out(`skimlint: nothing ${scope}.
`);
    return 0;
  }
  const shown = findings.length > worst2.length ? `; worst ${worst2.length}` : "";
  const viewport = `${model.viewport.cols}x${model.viewport.rows}`;
  out(`skimlint: ${findings.length} function(s) ${scope}${shown} (viewport ${viewport}):
`);
  out(worst2.map(formatFinding).join("\n") + "\n");
  return 0;
}
function cmdHook() {
  if (process.env.SKIMLINT_HOOK === "off") return 0;
  let input;
  try {
    input = JSON.parse(readFileSync14(0, "utf8"));
  } catch {
    return 0;
  }
  const file = input.tool_input?.file_path;
  if (!file) return 0;
  const abs = resolve6(input.cwd ?? process.cwd(), file);
  const ext = abs.split(".").pop()?.toLowerCase() ?? "";
  if (!DEFAULT_SCAN.extensions.includes(ext) || /\.(blade|twig)\./.test(abs) || !existsSync8(abs)) return 0;
  try {
    const model = loadModel(findModel(dirname6(abs)));
    const findings = reviewEdit(abs, model, previousVersion(abs), relative5(input.cwd ?? process.cwd(), abs));
    if (findings.length === 0) return 0;
    out(JSON.stringify({ decision: "block", reason: agentMessage(findings, model) }) + "\n");
  } catch (e) {
    process.stderr.write(`skimlint hook: ${String(e)}
`);
  }
  return 0;
}
async function main(argv) {
  const [cmd, sub, ...rest] = argv;
  if (cmd === "scan") return cmdScan(argv.slice(1));
  if (cmd === "init") return cmdInit(argv.slice(1));
  if (cmd === "explain") return cmdExplain(argv.slice(1));
  if (cmd === "hook") return cmdHook();
  if (cmd === "baseline") return cmdBaseline(argv.slice(1));
  if (cmd === "check") return cmdCheck(argv.slice(1));
  if (cmd === "calibrate" && sub === "sample") return cmdSample(rest);
  if (cmd === "calibrate" && sub === "serve") return cmdServe(rest);
  if (cmd === "calibrate" && sub === "fit") return cmdFit(rest);
  if (cmd === "calibrate" && sub === "compare") return cmdCompare(rest);
  if (cmd === "calibrate" && sub === "eval") return cmdEval(rest);
  if (cmd === "study") return (await Promise.resolve().then(() => (init_study_cli(), study_cli_exports))).cmdStudy(argv.slice(1));
  if (cmd === "corpus") return (await Promise.resolve().then(() => (init_corpus_cli(), corpus_cli_exports))).cmdCorpus(argv.slice(1));
  out(USAGE3);
  return cmd === void 0 || cmd === "--help" || cmd === "-h" ? 0 : 1;
}
main(process.argv.slice(2)).then((code) => process.exitCode = code);
