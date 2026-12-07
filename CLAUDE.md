# CLAUDE.md

skimlint: a language-agnostic tool that scores how code *looks* (rhythm, indentation staircase, density,
waterfalls, edges) and ranks the units that are hardest to scan. Maintained by Opencals (`letsopencals/skimlint`).

## Layout
- `packages/core`: engine, CLI and language server (npm `skimlint`). Run `npm test` and `npm run typecheck` at the root.
- `packages/vscode`, `packages/jetbrains`, `plugin/` (Claude Code), `action.yml`: adapters. `npm run bundle`
  rebuilds `plugin/dist`, which is committed and checked in CI.
- `apps/study`: the Next.js voting app. `data/corpus`: open-source snippets (append-only: votes name their ids).
  `data/votes`: accepted votes.
- `docs/DESIGN.md` explains the grid, segmentation, features and scoring. Keep it in sync with the code.

## Rules
- **Language-agnostic:** no parsers and no per-language logic. Only the character grid (L0), TextMate-grammar
  highlight classes (L1) and small cross-language vocabularies applied the same way to every file.
- **Only open-source or hand-written code in the repo.** Fixtures, examples and corpus snippets carry their source
  and licence. Anything sampled from private code stays in `.corpus/` (gitignored).
- Never change an existing file in `data/corpus/units/`; add new repos with `skimlint corpus extract --only`.
- Never push, publish or add a remote unless a maintainer asks.
