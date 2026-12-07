# Integrations

All adapters score with one **model file**, so a unit gets the same score in the editor, in CI and in the
report. Find order: `.skimlint/model.json` in the file's folder or the nearest parent, else the bundled
model (`packages/core/models/default.json`: weights from the public votes, a 120 × 50 viewport, norms from 25
open-source repos in 12 languages).

## 1. Model, baseline and the ratchet (CLI / CI)

```sh
npm run build                                   # once; the editor needs dist/
skimlint init .                                # freeze norms, weights, viewport, thresholds → .skimlint/model.json
skimlint baseline                              # every file's burden today → .skimlint/baseline.json
skimlint check --changed --base origin/master  # only files changed vs the base branch
skimlint check src/ --format sarif > skimlint.sarif
skimlint check --changed --ratchet             # also lower the baseline for files that improved
```

Rules (`src/check/check.ts`):
- **regression** (error): a file in the baseline whose burden (sum of its units' positive badness) rose
  above `baseline × (1 + tolerance) + slack`, where slack is a quarter of the model's p95 badness; the message names the units that got worse.
- **new-file** (error): a file not in the baseline with a unit above the warning threshold.
- **hotspot**: any unit above the info threshold (p95 → note) or warning threshold (p99 → warning).
- Exit code 1 on any error. Units are matched across edits by header text + occurrence, not line numbers.
- `--ratchet` writes improvements back, so the baseline only ever goes down.

Commit `.skimlint/model.json` and `.skimlint/baseline.json`. Re-run `init` only on purpose (new weights,
new viewport); it moves every score.

## 2. Language server (any editor, any language)

`npx -y -p skimlint skimlint-lsp --stdio`, or with no install `node <skimlint>/plugin/dist/skimlint-lsp.mjs --stdio`

- A diagnostic on the **header line** of each unit above p95 (information) or p99 (warning), e.g.
  *Hard to scan (top 0.5%): a 42-line block without a blank line; 3 ternaries on one line; 31% of lines
  wider than 120 columns*.
- **Hover** on that header: badness = shape × size, percentile, every driver in plain words with its σ.
- Re-scores 300 ms after you stop typing. No parser: every file type works.

### PhpStorm / WebStorm (JetBrains)
The "Language Servers" settings page comes from the LSP4IJ plugin; it is not built into the IDE.
1. Settings → Plugins → Marketplace → install **LSP4IJ** (Red Hat), restart.
2. Settings → Languages & Frameworks → **Language Servers** → `+` → *New Language Server*.
3. Name `skimlint`; Command: `npx -y -p skimlint skimlint-lsp --stdio` (details: [packages/jetbrains](../packages/jetbrains/README.md)).
4. *Mappings* tab → *File name patterns*: `*.php`, `*.ts`, `*.tsx`, `*.js`, `*.jsx` (add more as needed).
5. Open a file: hard-to-scan functions get a highlight on their first line; hover it for the reasons.

### WebStorm and other JetBrains IDEs
Same steps as PhpStorm, with **Mappings → File name patterns** `*.ts`, `*.tsx`, `*.js`, `*.jsx`, **one pattern per
line** (a comma-separated list in one field is read as a single pattern and matches nothing). The server stays
"stopped" until a matching file is opened; if the trace shows `initialize` but never `textDocument/didOpen`, the
mappings do not match. Note: the 95th–99th percentile band is sent as Information, which JetBrains renders faintly;
a tidy repo may have nothing above p99, so they show few or no yellow warnings.

### VS Code
Install **skimlint** (publisher `opencals`) from the Marketplace, or from Open VSX in Cursor and Windsurf.
Settings: `skimlint.enable`, `skimlint.modelPath`. See [packages/vscode](../packages/vscode/README.md).

### Neovim
```lua
vim.lsp.start({ name = 'skimlint', cmd = { 'node', '<path-to-skimlint>/plugin/dist/skimlint-lsp.mjs', '--stdio' } })
```

## 3. Claude Code plugin: readability feedback for code Claude writes

```
/plugin install skimlint --marketplace letsopencals/skimlint
```
(Claude Code 2.1.275+; older: `/plugin marketplace add letsopencals/skimlint`, then `/plugin install skimlint@skimlint`.)
Needs Node.js 22+; the CLI and language server ship inside the plugin as single files.

- **Hook** (PostToolUse on `Edit|MultiEdit|Write`): scores the edited file against its **git HEAD** version.
  If the edit added a function in the worst 5% of the corpus, or made one clearly worse (Δ ≥ 0.5 and now in
  the worst 10%), Claude gets a note: which function, why it is hard to scan (plain words + typical values)
  and how to fix it. Untouched legacy code is never reported. Never fails a tool call;
  `SKIMLINT_HOOK=off` disables it.
- **Skill** `readable-code`: the calibrated preferences (fit the viewport, steps not walls, patterns,
  shallow nesting, no ternary ladders, named logic, descriptive names) and the refactoring workflow.
- **Command** `/skimlint:review [path]`: lists the hardest-to-scan functions and refactors the chosen ones,
  then reports before/after.
- CLI used by all three: `skimlint explain <path…>` (worst functions + hints) and `skimlint hook`.

### Try it locally
### From a clone
```sh
npm install && npm run build                       # in a checkout the plugin uses packages/core/dist
claude --plugin-dir ./plugin                       # one session with the plugin loaded
```
- **Language server:** the plugin also starts the skimlint language server, so Claude sees the same hints the
  editor shows.

## Why no Docker for the language server
The editor starts and stops the server itself (LSP4IJ spawns it when a mapped file opens); it needs no running
session. Docker would add start-up time and require mounting every repo for no gain.
