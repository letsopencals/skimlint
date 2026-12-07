# skimlint for VS Code and Cursor

Flags the functions that are hard to scan: walls of code without a blank line, deep indentation staircases,
ternary ladders, packed boolean logic, lines past the edge of your screen. skimlint scores how code looks,
not what it says, so it works for every language and file type, with no parser and no setup.

## Install

Until the extension is on the marketplaces, install it from a file:

1. Download `skimlint.vsix` from the latest [release](https://github.com/letsopencals/skimlint/releases).
2. VS Code or Cursor: Extensions view → `⋯` menu → **Install from VSIX…** → pick the file. Or from a terminal:
   `code --install-extension skimlint.vsix` (Cursor: `cursor --install-extension skimlint.vsix`).

From a clone instead: `npm install && npm run bundle && cd packages/vscode && npx @vscode/vsce package --no-dependencies`.

## What you see

- A hint on the first line of each function that is harder to scan than 95% of functions (information), and
  a warning above 99%. The message says why, in plain words, for example *a 42-line block without a blank
  line; 3 ternaries on one line*.
- Hover the line for the numbers: the percentile, the badness score and each reason against its typical
  value.
- Scores update 300 ms after you stop typing.

## Settings

| Setting | Default | What it does |
|---|---|---|
| `skimlint.enable` | `true` | Turn the diagnostics on or off. |
| `skimlint.modelPath` | empty | A model file to score with: absolute, relative to the first workspace folder, or with `${workspaceFolder}`. Empty means the nearest `.skimlint/model.json` above each file, else the model built into the extension. |

## A shared model for your team

The built-in model works out of the box. To score the way your team reads, freeze a model from your own code
and commit it, so the editor, CI and the CLI all agree:

```sh
npx -y skimlint init .   # writes .skimlint/model.json
```

## Requirements

None. The language server is bundled with the extension and runs on the editor's own Node.js.

## Other editors

The same server works in JetBrains IDEs (via LSP4IJ), Neovim and Claude Code. See
[the skimlint repository](https://github.com/letsopencals/skimlint).

## License

MIT
