# Votes

One folder per voter: `gh-<github-login>/` for votes from the hosted study, `local-<name>/` for votes collected
with a local copy of the app. Each folder holds `profile.json` (languages, experience, editor, theme, consent) and
one or more `<batch>.jsonl` files with one answer per line:

```json
{"v":1,"rater":"gh-octocat","a":"<unit id>","b":"<unit id>","choice":"a","kind":"pair","ms":6400,
 "servedAt":"2026-12-10T09:12:37Z","at":"2026-12-10T09:12:44Z","seq":118,"client":"study@0.1.0"}
```

`a` is the unit shown on the left; unit ids point into [`data/corpus`](../corpus). `choice` is `a`, `b`, `same`
or `skip`; `kind` is `pair`, `repeat` (a mirrored repeat of an earlier pair, `repeatOf` = its `seq`) or `check`.

Votes from the hosted study are published under the voter's GitHub login, with their consent. Licence: CC BY 4.0.
To have your votes removed, open an issue or email the maintainers.
