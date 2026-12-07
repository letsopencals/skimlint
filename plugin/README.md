# skimlint for Claude Code

Tells Claude when the code it just wrote is hard for a human to scan (walls of code, deep nesting, ternary
ladders, lines past the viewport) and how to make it readable. skimlint scores how code looks, not what it
says, so it works for any programming language.

## Install

```
/plugin install skimlint --marketplace letsopencals/skimlint
```

On Claude Code older than 2.1.275, add the marketplace first:

```
/plugin marketplace add letsopencals/skimlint
/plugin install skimlint@skimlint
```

Only Node.js 22 or later is needed. The plugin ships a self-contained CLI and language server in `dist/`, so
there is no npm install and no network access on each edit.

## What it adds

- **Hook** after `Edit`, `MultiEdit` and `Write`: scores the edited file against its git HEAD version. If the
  edit added a function in the worst 5% or made one clearly worse, Claude gets a note with the reasons and a
  fix. Untouched code is never reported. `SKIMLINT_HOOK=off` turns it off.
- **Language server** (`lspServers`): diagnostics on the first line of hard-to-scan functions, with a hover
  that explains them. Each file extension can have only one language server in Claude Code, so if another
  enabled plugin claims the same extension (for example a TypeScript language server), only the one
  registered first is used for those files; the `/plugin` Errors tab names the one that is not used.
- **Skill** `readable-code`: the preferences behind the score and a refactoring workflow.
- **Command** `/skimlint:review [path]`: lists the hardest-to-scan functions and refactors the ones you pick.

## Model

Scores come from the nearest `.skimlint/model.json` above the file (create one with `skimlint init .`),
else from the model built into the plugin. See the repository README for the CLI, the editor extensions and
the GitHub Action.
