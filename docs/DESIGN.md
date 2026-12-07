# Design

## The principle: language-agnostic

skimlint looks at code the way someone with bad eyesight would: they can't read the symbols, but they
can see whether the text is aligned, broken into paragraphs, nested into a staircase, or one dense wall.
**No metric depends on knowing the language.** There is no parser and no per-language rule.
A new language works on day one.

Two layers of perception, both language-blind in their *logic*:

| Layer | Name | What it sees | Language knowledge |
|---|---|---|---|
| **L0** | *squint* | Each character's glyph class: space, letter, digit, symbol, bracket, quote | None. Always on. |
| **L1** | *highlight* | Each token's highlight class, the colours an editor would paint: keyword, identifier, type, string, number, comment, operator, punctuation | Comes only from an off-the-shelf **TextMate grammar** (the ones VS Code uses, via Shiki), picked by file extension. The grammar is data; skimlint has no per-language code. Falls back to L0 if no grammar exists. |

L0 is the core hypothesis: **the shape alone carries most of the readability signal.** L1 tests how much
colour adds on top. We measure that gain explicitly (an ablation) instead of assuming it.

Explicitly out of scope: syntax trees, type information, per-language cognitive complexity. Where those
used to carry signal (nesting, branching), we use visual stand-ins (staircase, operator-led runs).

## Pipeline

```
file ──► grid ──► units ──► features ──► score ──► report / ratchet
         (L0/L1)  (indent    (per unit)   (weights
                   tree)                   from calibration)
```

### 1. Grid

A file becomes a matrix: one row per line, one column per character cell, tabs expanded to the inferred
tab width. Each cell holds a class:

- **L0 classes:** `space`, `word` (letters, `_`, `$`), `digit`, `symbol` (operators, `.`, `,`, `;`, `<>`),
  `bracket` (`()[]{}`), `string`, `comment`. `string` and `comment` come from universal conventions only:
  quote pairs (`'` `"` single-line; `` ` `` `"""` `'''` multi-line), `//`, `/* */`, `#` followed by a space,
  and `<!--`. `<>` count as symbols because they are ambiguous (generics, comparisons, JSX).
- **L1 classes** (when a grammar exists): `keyword`, `identifier`, `type`, `string`, `number`, `comment`,
  `operator`, `punctuation`, `space`.

The same grid drives the metrics and the thumbnails, so what you see is exactly what is measured.

### 2. Units: language-agnostic segmentation

We need to rank *methods*, but we can't parse methods. Instead, an **indentation tree**:

1. Indent of a line = leading whitespace width (tabs expanded to 4). The indent unit is the most common
   positive indent step between structural lines (2, 4, …).
2. *Structural* lines are non-blank lines that are not only comment or only string body (docblocks,
   the middle of multi-line literals). Only they shape the tree.
3. A **block** = a header line, the lines indented deeper than it, then at the header's indent:
   - any number of **continuations**: a line that starts with a closing bracket and ends with an
     opener or `:` (`} else {`, `) {`, `): Foo {`, `) -> int:`), or a line of only openers (Allman `{`);
   - one optional **closer**: a line starting with a closing bracket (`}`, `});`, `}, [deps]);`), `</tag>`,
     or an `end`-style word (`end`, `endif;`, `fi`, `done`).
4. **Containers** are blocks whose header's lead-in (the words before the first `(`, `{`, `=` or `:`)
   contains a word from a small cross-language vocabulary: `class interface trait enum struct impl module
   namespace object extension protocol record mixin describe context suite`. We descend into
   containers. Every other block of 4 or more lines at the top level or directly in a container is a
   **unit**. A unit is never split, however large: the size is the finding.
5. The file itself is also scored, for the per-file ratchet (line-weighted mean of its code units).

This works for braces (PHP PSR-12 with Allman braces, TS, Go, Java), `end` (Ruby, Lua) and pure
indentation (Python). Decorators and attributes (`@Get()`, `#[Route]`) stay outside the unit, and a
React component is one unit, hooks and JSX included.

An earlier rule ("a block is a container when sizeable children cover 70% of it") was dropped: it split
ordinary functions whose bodies are two big `if`/`foreach` blocks.

Known weak spots: badly indented code (the indentation is the signal, so poor segmentation is itself a
finding); object-literal containers without a container word (Vue options API, `module.exports = {…}`)
become one unit.

### 2b. Data units and templates

Some units are data, not logic: country lists, translations, config arrays, test data providers. They
are huge and would swamp the ranking. A unit is **data** when
`comma_end_share + literal_share ≥ 0.9` (share of structural lines ending in `,` plus share of code ink
that is string or digit cells). Data units are listed apart, largest first, and are not part of the
normalisation. The threshold catches long lists, translation tables and test data, and keeps code that
merely contains big arrays as code.

Template files (`.blade.php`, `.twig`, `.erb`, `.hbs`, …) are markup and are skipped unless `--templates`
is given. Minified files (any line over 1000 cells) are skipped.

### 3. Features (per unit)

All features come from the grid. ✱ marks features that need L1.

**Rhythm**: does the code breathe in steps?
- `para_max`: longest run of non-blank lines (a *paragraph*).
- `para_p50`: median paragraph length.
- `monolith_share`: share of the unit's lines in its largest paragraph.
- `overblank`: share of one-line paragraphs, when the unit has 4 or more paragraphs (confetti, the LLM pattern).
- `blank_ratio`: blank lines / lines. Reported, but rhythm features matter more than the raw ratio.

**Staircase**: how deep and jagged is the left edge?
- `depth_max`, `depth_mean`: indent levels relative to the unit's header.
- `indent_area`: sum of depth over lines, divided by lines. The "mass" of the staircase.
- `jaggedness`: Σ|Δdepth| / lines. How often the edge steps.
- `deep_share`: share of lines at depth ≥ 4.

**Density**: how much ink per line?
- `ink_p90`: 90th-percentile non-space cells per line.
- `runs_p90`: 90th-percentile class-runs per line (L0 tokens).
- `symbol_ratio`: symbol + bracket cells / ink. "Symbol soup".
- `inline_nesting_max`: deepest bracket nesting within a single line (`f(g(h(x)))`).
- `colour_switches_p90` ✱: class changes per line. Dorn's highlight regions, i.e. visual noise.

**Edges**: is the right edge calm?
- `len_mean`, `len_std`, `len_p95`, `long_share` (> 100 cells).

**Waterfalls**: lines led by an operator. Split in two because they read differently:
- `cascade_run_max`: longest run of lines led by `?` `:` `&&` `||` `??` `|` `&` `+`: ternary ladders,
  boolean ladders, union types.
- `chain_run_max`: longest run of lines led by `.` `->` `?.` `?->` `|>`: fluent chains, usually fine
  (`->where()->orderBy()->get()`), so it starts with a low weight.
- `inline_ternary_max`: most standalone ` ? ` marks on one line (nested inline ternaries).

**Data-ness** (context, weight 0; used to classify units):
- `literal_share`: string and digit cells / code ink.
- `comma_end_share`: share of structural lines ending in `,`.

**Alignment** (Dorn): do things line up?
- `align_score`: share of adjacent line pairs that share an ink column (e.g. aligned `=` or `:`) beyond
  the indent. Weak signal, maybe dropped after calibration.

**Words**: what do the names look like, without reading them?
- `short_word_share`: share of word runs of 1–2 characters (abbreviations, `x`, `el`), excluding a tiny
  universal stoplist (`if`, `of`, `to`, `in`, `id`, `i`).
- `long_word_share`: share of word runs over 30 characters.
- `comment_share` ✱, `comment_echo` ✱: word overlap between a comment and the next code line (the
  redundant-comment pattern from the LLM studies).

**Concepts** (catch "many things in play" code whose layout is tidy):
- `vocabulary`: distinct names (context).
- `vocab_richness`: Herdan's C = log(distinct names) / log(names used).
- `name_len_mean`: mean name length.
- `logic_per_line` (in waterfalls): inline `&&` `||` `??` ` ? ` per line.

**Pattern**: repetition makes long code easy, randomness makes short code hard.
- line *signature*: names → `w`, strings → `q`, digits → `d`, symbols literal (`$row['a'] = $x->a;` → `w[q]=w->w;`).
- `repeat_share`: share of lines with the same signature (and indent) as a neighbour.
- `prefix_share`: share of lines that start like a neighbour (first run literal + next shapes).
- `shape_entropy`: Shannon entropy of the signatures / log2(lines): 0 = one pattern, 1 = all different.

**Viewport**: the reader's screen in cells, from `skimlint.config.json` (default 120 × 50).
`long_share` counts lines wider than it; `overflow_rows` = lines below it / rows.

**Size**: `lines`, `ink_total`. Context only: size enters the score as exposure, not as a shape feature.

### 4. Score

1. Normalise each feature to a robust z-score (median and MAD) against the **reference corpus** (code
   units only; the shipped model uses 25 open-source repositories), clipped to ±4σ, so no single feature dominates.
2. **Shape** = `Σ wᵢ · zᵢ / Σ|wᵢ|`: how the unit looks per line, independent of its size. Weights come from
   pairwise votes (see [team-weights.md](team-weights.md) and the study app).
3. **Exposure** = `log2(1 + lines / 20)`: how much of that shape a reader has to get through (16 lines → 0.85,
   92 → 2.5, 463 → 4.6).
4. **Badness** = `shape × exposure` when shape is above typical, else `shape`. Ugliness accumulates with
   size, but a small ugly unit cannot dominate, and a large clean unit is not punished for size alone.
5. A file's **burden** = the sum of its code units' positive badness.
6. Report **ranks and percentiles**, never a bare absolute number. Badness is only meaningful relative to
   the corpus.

### 5. Report and ratchet

- **Thumbnail:** each unit's grid drawn as an SVG, one small rectangle per run of a class, letters
  gone. Lets a human see the shape at a glance, and becomes the "squint" view in calibration.
- **HTML report:** worst units first, thumbnail + feature bars + a link to the file and line.
- **JSON:** per unit and per file, for CI.
- **Ratchet:** `skimlint baseline` writes per-file scores; `skimlint check` fails if a changed file got
  worse than its baseline beyond a tolerance. In diff mode only changed units are scored.

### L1 rendering
`src/highlight/`: Shiki (VS Code's TextMate grammars, picked by file extension) with `jetbrainsDark`, a theme
approximating JetBrains' Dark scheme: keywords/literals orange `#CF8E6D`, variables, properties and constants
purple `#C77DBB`, functions blue `#56A8F5`, strings green `#6AAB73`, numbers `#2AACB8`, tags `#D5B778`. A unit
cut from its file is wrapped for the grammar (`<?php`, a class around indented methods) and the wrapper lines
are dropped. Used by the rating page today; L1 features will read the same tokens.

## Integrations: IDE, lint, CI, agents

One core library, several thin adapters. Every adapter shows the same findings.

| Adapter | Reach | What it shows |
|---|---|---|
| **CLI** (`skimlint scan`, later `check`) | anywhere | HTML report, JSON, ratchet exit code |
| **Language server (LSP)** | VS Code, all JetBrains IDEs (PhpStorm, WebStorm), Neovim, Zed, Helix, Sublime; **every file type** | a diagnostic on each unit header that crosses a threshold ("wall of 42 lines", "ternary ladder ×6"), hover with the shape thumbnail and drivers, code actions |
| **ESLint plugin** | JS/TS projects that already run ESLint, in editor and CI | the same diagnostics as ESLint rules (`skimlint/wall`, `skimlint/staircase`, `skimlint/cascade`, `skimlint/density`, `skimlint/score`) |
| **SARIF output** | GitHub code scanning, GitLab, reviewdog | inline PR annotations without a bot |
| **Agent hook** | Claude Code and other agents | the report for files the agent just touched |

Why LSP is the core and not ESLint: ESLint lints JS/TS (other languages only through community parsers),
while skimlint needs no parser at all. One language server covers PHP in PhpStorm and TSX in VS Code
alike. The ESLint plugin is still worth having because many JS teams only accept what ESLint reports. Its
rules read `context.sourceCode.text` and call the core; no ESLint AST is needed.

**Per-file linting needs fixed norms.** A scan normalises against the whole corpus; an editor sees one
file. Adapters therefore load committed norms and weights (`.skimlint/model.json`, written by
`skimlint calibrate`/`baseline`, or the bundled defaults), so a unit's score is the same in the editor,
in CI and in the report.

**Thresholds:** a diagnostic when a unit lands above a percentile of the reference corpus (default p95
→ warning, p99 → error), or when a single family crosses its own limit (e.g. a paragraph over 25 lines).
Severity and limits are configurable.

**Auto-fix: what is honest.** Most shape problems need a refactor, not a mechanical edit.
- *Safe mechanical fixes* (ESLint `fix` / LSP quick fix): trim overblanking (collapse confetti blank
  lines), break a wall at an existing logical seam (before `return`, after a run of declarations,
  around a nested block), split over-long lines that a formatter would accept. Only whitespace changes,
  never tokens.
- *Suggested fixes:* everything else (extract a method, flatten nesting with early returns, replace a
  ternary ladder with a lookup or `if` chain). Shown as a code action that hands the unit and its shape
  report to an AI agent ("Refactor with Claude"), or as an explanation on hover.

## Implementation

- **TypeScript on Node 22**, distributed as a CLI (`npx skimlint`). No framework.
- **L0** is pure string processing. **L1** uses Shiki (TextMate grammars).
- **Calibration fit** is L2-regularised logistic regression on feature differences (Bradley–Terry),
  about 50 lines with gradient descent, no ML dependency.
- **Tests:** vitest, with fixture files in several languages, including deliberately ugly ones.

Layout:

```
packages/core/src/
  grid/        # L0 classifier
  highlight/   # L1: Shiki token classes (rating pages only; loaded lazily)
  segment/     # indent unit, indentation tree, unit selection
  features/    # one file per feature family + the registry (index.ts)
  score/       # normalisation, weights, ranking
  scan/        # file walker, scan pipeline, data/code classification
  model/       # the model file: weights, norms, viewport, thresholds
  check/       # baseline and ratchet
  lsp/         # language server
  agent/       # Claude Code hook and `explain`
  report/      # SVG thumbnails, HTML
  calibrate/   # local pairwise rating page and Bradley–Terry fit
  study/       # open-source corpus, votes, vote checks, gated training, reading profiles
  cli.ts
packages/core/test/   # vitest; fixtures are hand-written
packages/vscode/      # VS Code / Cursor client for the language server
plugin/               # Claude Code plugin (with single-file bundles in plugin/dist)
apps/study/           # the voting app
data/corpus/          # open-source snippets with their licences
data/votes/           # accepted votes
```
