---
name: readable-code
description: How to write and refactor code so a human can scan it, not only so it works. Use when writing or changing functions, when the skimlint hook reports a hard-to-scan function, or when asked to make code more readable or clearer.
---

# Readable code (skimlint)

Code is read by people scanning a screen. They see its *shape* before its words: paragraphs, the staircase
of indentation, dense walls, cascades of operators, the right edge. Write so the shape is calm and regular.

## The reader's screen
- A function should fit one screen: about **120 columns × 50 lines** (or the viewport in `skimlint.config.json`). Wrap lines before 120; when a function
  runs past 50 lines, extract steps into well-named helpers.

## Rules of thumb (from the calibrated preferences)
- **Steps, not walls.** Group lines into short paragraphs, one step each, separated by a blank line. No block
  of more than ~10–12 lines without a break. But no confetti either: don't put blank lines between closely
  related one-liners.
- **Patterns read themselves.** Repetitive code (column assignments, constants, plain JSX, a list of cases) is
  easy when every line has the same shape. Keep such blocks uniform, group similar statements together, and
  align `=` / `=>` when it helps. Long but regular is fine; short but random is hard.
- **Shallow nesting.** Use guard clauses and early returns; extract nested loops/conditions into functions.
  Avoid in-and-out zig-zag indentation.
- **No ternary ladders.** Never nest ternaries or chain `? :` across lines; use `if / else if`, or a lookup map.
- **Name the logic.** Don't pack `&&`, `||`, `??` into long lines; assign parts to well-named booleans.
- **Unnest calls.** `f(g(h(x)))` → named intermediate values.
- **Names.** Descriptive names, no 1–2 letter abbreviations (loop `i` is fine); don't let one function juggle
  dozens of names; split it so each part owns its state.
- **One kind of thing per unit.** A component that mixes markup, helpers and logic is hard; move helpers and
  logic out so the component reads as plain markup.

## Workflow
1. When the skimlint hook reports a function, refactor *that function* for readability without changing
   behaviour: apply the hint it gives, keep tests green, then continue the task.
2. To check code on demand: `skimlint explain <file-or-dir>` (or `/skimlint:review <path>`). It lists the
   hardest-to-scan functions, why, and what to do.
3. Don't fight the tool on generated code or deliberate data tables; say so and move on.
