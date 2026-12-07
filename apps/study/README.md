# skimlint study app

A small Next.js site where developers compare two functions from the same open-source project and pick the
one that reads better. The answers train skimlint's readability model, and each voter gets a reading
profile and a personal model file for their editor.

It runs in two modes:

- **Local** (no environment variables): no accounts. The voter types a name, and every answer is written as it
  is given to `data/votes/local-<name>/<batch>.jsonl`, with the voter's profile in `profile.json`. Commit
  those files and open a pull request like any other change.
- **Hosted** (GitHub variables set): answers stay in the browser until the voter submits. Submitting signs
  them in with GitHub (identity only) and a GitHub App commits the batch to `data/votes/gh-<login>/` on a branch
  `votes/gh-<login>`, opening or updating one pull request per voter.

## Run locally

```sh
npm run build                                  # builds the core library the app imports (packages/core/dist)
npm run dev -w skimlint-study       # http://localhost:4848
```

The app reads the snippet pool from `data/corpus/units/*.jsonl` (and repo licences from
`data/corpus/manifest.json`). Without a corpus it falls back to the hand-written snippets in `fixtures/`, which
are labelled as fixtures on the start page.

Tests (pair sampler, tickets, vote validation, GitHub client against a mocked API):

```sh
npx vitest run -c apps/study/vitest.config.ts
```

## Pages

| Path | What |
|---|---|
| `/` | What the study is, what is stored and published; local name or "start voting" |
| `/profile` | 30-second profile, every field optional: languages (daily / used / never), years, editor, code theme, AI share |
| `/vote` | Two units side by side. <kbd>←</kbd> left, <kbd>→</kbd> right, <kbd>↓</kbd> same, <kbd>s</kbd> skip, <kbd>u</kbd> undo |
| `/me` | Reading profile after 20 answers, personal model download, share link, submit (hosted) |
| `/share?d=…` | Share card; the link carries only the profile headline |

API routes: `POST /api/pair`, `POST /api/answer`, `POST /api/reading-profile`, `POST /api/submit` (hosted),
`POST /api/undo`, `POST /api/profile`, `GET /api/history` (local), `GET /api/auth/login`,
`GET /api/auth/callback`, `POST /api/auth/logout`, `GET /api/me`.

## How pairs are chosen

The server picks every pair and signs a ticket (HMAC-SHA256 with `STUDY_SECRET`) holding both unit ids, the
kind of pair and the time it was served. A vote is only accepted with its ticket, so the page can't choose its
own pairs or shorten its timings. Every unit is scored once at startup with the core library's default model.

- Both units come from the same repo and language.
- A language is picked with weight 1 / (1 + answers already given in it), then a repo the same way, so voters
  see every language, including ones they never use.
- About 1 in 12 pairs is a mirrored repeat of an earlier answer (at least 5 answers back, each repeated once),
  and about 1 in 12 a check pair: a unit from the best quarter of its repo's scores against one from the worst.
- Other pairs: 85% size-matched (second unit 0.6–1.6 × the lines of the first); 80% narrow (one of the 3 closest
  scores), 20% wide (from the farther half). Pairs already shown and units from the last 3 pairs are avoided
  while there are alternatives.
- Sides are random. There is no cap on the number of votes.

## Environment

See [.env.example](.env.example).

| Variable | Needed for | Meaning |
|---|---|---|
| `STUDY_SECRET` | hosted | HMAC key for tickets and the session cookie. Locally a random key is kept in `apps/study/.cache/dev-secret` |
| `STUDY_CORPUS_DIR` | optional | Snippet pool (default `<repo>/data/corpus`) |
| `STUDY_VOTES_DIR` | optional | Where local mode writes votes (default `<repo>/data/votes`) |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | hosted | OAuth app for sign-in; setting the id turns hosted mode on |
| `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_APP_INSTALLATION_ID` | hosted | GitHub App that writes the votes |
| `STUDY_REPO`, `STUDY_BASE_BRANCH` | hosted | `owner/name` of the vote repo and the branch PRs target (default `main`) |
| `STUDY_PUBLIC_URL` | optional | Public origin for the OAuth callback |
| `GITHUB_API_URL`, `GITHUB_WEB_URL` | optional | GitHub Enterprise, or a mock server |

Hosted mode fails at sign-in with a message naming any missing variable, and never falls back to the dev
fixtures.

## Set up GitHub (hosted mode)

**1. OAuth app (sign-in).** GitHub → Settings → Developer settings → OAuth Apps → New OAuth App.

- Homepage URL: your site, e.g. `https://study.example.com`.
- Authorization callback URL: `https://study.example.com/api/auth/callback`.
- Copy the client id and generate a client secret into `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`.

The app asks only for `read:user`, reads the login, and forgets the token. Emails are never stored.

**2. GitHub App (writes votes).** In the organisation that owns the vote repo: Settings → Developer settings →
GitHub Apps → New GitHub App.

- Webhook: off.
- Repository permissions: **Contents: Read and write**, **Pull requests: Read and write**. Nothing else.
- Where can it be installed: only this account.
- Create it, note the **App ID** (`GITHUB_APP_ID`), generate a **private key** (`GITHUB_APP_PRIVATE_KEY`; paste
  the PEM, with newlines written as `\n` if your host needs one line).
- Install it on **only the vote repo**. The installation id is the number at the end of the installation's
  settings URL (`.../settings/installations/<id>`) → `GITHUB_APP_INSTALLATION_ID`.

Each submission is re-checked on the server: every vote needs a valid ticket, the rater must be
`gh-<signed-in login>`, and the voter must have agreed to publication. A voter can submit at most 10 batches an
hour (per server instance) of at most 5,000 votes.

## Deploy to Vercel

1. Import the repo in Vercel and set the project's **Root Directory** to `apps/study`. Vercel installs the
   workspace from the repo root.
2. Build command: leave the default (`npm run build`). The app's build script compiles the engine in
   `packages/core` first, since the app imports its `dist`.
3. Add the environment variables above for Production (and Preview, with a separate OAuth app whose callback
   points at the preview domain, if you want previews to sign in).
4. Deploy, then sign in once and submit a few test votes; check the PR in the vote repo.

The corpus (`data/corpus`), the default model (`packages/core/models`) and the fixtures are read from disk at
runtime; `next.config.ts` lists them in `outputFileTracingIncludes` so they ship with the functions. Rate limits
are kept in memory per function instance.

## A team fork

1. Fork the repo. Put your own snippets in `data/corpus/` (same format as the shared pool), or keep the
   open-source pool.
2. Run the app locally, each teammate votes under their own name, and commit `data/votes/local-*/` in a PR.
3. Or deploy the fork to Vercel with your own OAuth app and GitHub App pointing `STUDY_REPO` at the fork, so
   teammates vote from a link and their votes arrive as PRs.
4. Train your team's model from the votes and commit it as `.skimlint/model.json`.

## Code themes

The core tokenizer colours code with its JetBrains-dark palette. Each of its colours stands for one token role
(keyword, string, function, member, …), so `lib/render.ts` emits role classes and `app/globals.css` maps the
roles to JetBrains dark/light and VS Code dark/light colours. The VS Code themes are therefore approximations:
VS Code's own grammars group a few tokens differently.
