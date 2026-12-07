# skimlint

Score how code **looks**, not what it says, for any programming language.

skimlint reads source the way someone with bad eyesight would: it can't make out the symbols, but it
sees the paragraphs, the staircase of indentation, the dense walls, the cascades of operators and
the ragged right edge. It ranks the worst-shaped functions and files, so humans can see where the
"only an AI can maintain this" code lives, and so an AI agent can check its own output before handing
it over.

It does not replace your linter. ESLint, PHPStan and friends check rules; skimlint catches what passes every
rule and still reads badly: 60-line walls with no blank line, ternary ladders, lines past the screen edge, five
levels of nesting, one-letter names. That is most of what AI-written code gets wrong.

- **Any language:** no parsers. It looks at the character grid, so PHP, TypeScript, Python, Go, Rust, Java,
  Ruby, Kotlin, C#, Swift and anything else work the same way.
- **Ranks and ratchets, no magic number:** it shows the worst functions in a repo, and in CI it only fails when
  a file got worse than it was.
- **Tuned by people, not by a paper:** the weights are fitted to developers' choices between pairs of real
  functions. The public study lets anyone vote, and your team can vote and train its own.

```sh
npx -y skimlint explain src/      # the worst functions and how to fix them
npx -y skimlint scan .            # an HTML report with thumbnails of every function
```

## Install

| Where | How |
|---|---|
| Claude Code | `/plugin install skimlint --marketplace letsopencals/skimlint` (Claude Code 2.1.275+; older: `/plugin marketplace add letsopencals/skimlint`, then `/plugin install skimlint@skimlint`). Needs Node.js 22+ only. |
| VS Code, Cursor, Windsurf | Download `skimlint.vsix` from the [latest release](https://github.com/letsopencals/skimlint/releases), then **Install from VSIX…** ([details](packages/vscode/README.md#install)). Marketplace listing coming. |
| JetBrains IDEs | LSP4IJ plus one server command: [packages/jetbrains/README.md](packages/jetbrains/README.md). |
| CI | The GitHub Action below. |
| CLI | `npx -y skimlint explain src/` |

## GitHub Action

Annotates a pull request with the changed functions that got harder to scan, and fails the check when a
baselined file got worse or a new file has a function above the 99th percentile. Commit
`.skimlint/model.json` (`skimlint init .`) and `.skimlint/baseline.json` (`skimlint baseline`) to use
your own model and the ratchet; without them it uses the built-in model and the new-file rule only.

```yaml
name: skimlint
on: pull_request

permissions:
  contents: read
  security-events: write # upload the SARIF report

jobs:
  skimlint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: letsopencals/skimlint@v0.1.0 # or pin the release commit SHA
        with:
          fail-on-regression: 'true'
          # base: ${{ github.event.pull_request.base.sha }}   (the default)
          # model: .skimlint/model.json                      (default: nearest one, else built-in)
```

The base commit defaults to the pull request's base (or the commit before a push) and is fetched if the
checkout is shallow. SARIF upload needs code scanning, which private repositories get only with GitHub
Advanced Security.

## Vote, and train your team's weights

The study shows two functions from the same open-source repo side by side, and you pick the one that reads
better. Every accepted vote lands in [`data/votes`](data/votes). A weekly job proposes new default weights only
when they predict voters it has never seen better than the current ones, and a maintainer merges them. (The
first weights were calibrated by the maintainers with the same pairwise method; the votes take over from there.)

- **Vote:** the study site (link at release), or locally: `npm install && npm run study`, then open
  http://localhost:4848.
- **Your own team's taste:** fork this repo, have everyone vote locally or on your fork's deployment, then
  `npm run train -- --min-raters 3`. Guide: [docs/team-weights.md](docs/team-weights.md).

## More

- [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md): model file, baseline and ratchet, the language server in each editor
- [docs/team-weights.md](docs/team-weights.md): a team's own weights from its own votes
- [apps/study/README.md](apps/study/README.md): run or deploy the voting app
- [docs/DESIGN.md](docs/DESIGN.md): how the grid, segmentation, features and scoring work

## Licence

Code: MIT. Votes in `data/votes`: CC BY 4.0. Snippets in `data/corpus` keep their own licences, listed in
[`data/corpus/NOTICE`](data/corpus/NOTICE).
