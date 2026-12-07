# Your team's own weights

skimlint's default weights come from public votes. A team that reads code differently can train its own in
under an hour, and keep the results in its own fork.

## 1. Fork and run the study app

```sh
git clone https://github.com/<your-org>/skimlint && cd skimlint
npm install
npm run study            # builds the engine and starts the app on http://localhost:4848
```

Each developer opens the app, types a name, answers the short profile (optional) and votes: ← left reads
better, → right, ↓ about the same, `s` skip, `u` undo. Twenty minutes per person is plenty; more is better.
Votes are written to `data/votes/local-<name>/`.

Want one link for the whole team instead? Deploy your fork's `apps/study` (see
[apps/study/README.md](../apps/study/README.md)); votes then arrive as pull requests to your fork.

## 2. Collect the votes

Each developer commits their `data/votes/local-<name>/` folder to the fork (directly, or in a pull request that
a teammate merges). Check a batch first with `npx tsx packages/core/src/cli.ts study check data/votes/local-<name>`.
The `vote-check` workflow only handles `gh-<login>` folders from the hosted app; in a private team fork you can
disable it.

## 3. Train

```sh
npm run train -- --min-raters 3 --out .cache/team
```

The report in `.cache/team/report.md` shows how well the new weights predict each person's held-out votes
compared with the current ones, and which features moved. It always writes the candidate to `.cache/team/model.json`, but
use it only when the report says **propose the candidate**; `--min-raters` and `--margin` set how strict that is.
With fewer than three people the held-out comparison says little; collect more votes first.

## 4. Use the model

Copy `.cache/team/model.json` to `.skimlint/model.json` in each of your code repos (or commit it to
`packages/core/models/default.json` in your fork and use your fork's plugin, extension and Action). Every adapter
picks up the nearest `.skimlint/model.json`, so the editor, CI and Claude Code all score with your team's taste.

To see one person's taste: `npx tsx packages/core/src/cli.ts study profile local-<name>`.
