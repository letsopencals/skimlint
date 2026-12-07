---
description: Find the hardest-to-scan functions in a file or folder and refactor them for readability
argument-hint: "[path] (default: files changed vs HEAD)"
---

Review code readability with skimlint and improve the worst functions.

1. Run `"${CLAUDE_PLUGIN_ROOT}/bin/skimlint" explain $ARGUMENTS` (if no path was given, run it on the files
   changed vs HEAD: `git diff --name-only HEAD` plus untracked files). If `${CLAUDE_PLUGIN_ROOT}` is not set
   in your shell, use `skimlint explain` (the plugin puts `skimlint` on the Bash tool's PATH).
2. Show the user the list (function, why it is hard to scan, suggested fix) and propose which to refactor.
3. Refactor the chosen functions following the readable-code skill, without changing behaviour. Run the
   relevant tests.
4. Run `explain` again on the same files and report before/after (percentile per function).
