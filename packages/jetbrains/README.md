# skimlint in JetBrains IDEs (PhpStorm, WebStorm, IntelliJ IDEA, PyCharm, ...)

JetBrains IDEs talk to language servers through the free **LSP4IJ** plugin (by Red Hat). skimlint has no
native JetBrains plugin yet; this setup takes about a minute and gives the same diagnostics and hovers as the
VS Code extension.

## 1. Get the server

Pick one:

- **Bundled file, no npm:** one file, needs only Node.js 22 or later:

  ```sh
  mkdir -p ~/.skimlint && curl -fsSL https://raw.githubusercontent.com/letsopencals/skimlint/main/plugin/dist/skimlint-lsp.mjs -o ~/.skimlint/skimlint-lsp.mjs
  ```
- **From npm:** nothing to download; the IDE runs it through `npx` (first start downloads the package).

## 2. Add the server in the IDE

1. Settings → Plugins → Marketplace → install **LSP4IJ**, then restart the IDE.
2. Settings → Languages & Frameworks → **Language Servers** → `+` → *New Language Server*.
3. Name: `skimlint`. Command, for the bundled file:

   ```
   node /Users/you/.skimlint/skimlint-lsp.mjs --stdio
   ```

   or, from npm:

   ```
   npx -y -p skimlint skimlint-lsp --stdio
   ```

   Use the full path to `node` (or `npx`) if the IDE does not see your shell's `PATH`, e.g.
   `/opt/homebrew/bin/node` or `~/.nvm/versions/node/v22.x.x/bin/node`.
4. **Mappings** tab → **File name patterns**: add each pattern on its own line, for example

   ```
   *.php
   *.ts
   *.tsx
   *.js
   *.jsx
   *.py
   ```

   **One pattern per line.** A comma-separated list in one field is read as a single pattern and matches
   nothing.
5. Open a file that matches. Hard-to-scan functions get a highlight on their first line; hover it for the
   reasons and the numbers.

## Troubleshooting

- The server shows as *stopped* until a file matching the mappings is opened. If LSP4IJ's trace shows
  `initialize` but never `textDocument/didOpen`, the mappings do not match the file.
- Functions between the 95th and 99th percentile are sent as *information*, which JetBrains renders faintly;
  only those above the 99th percentile show as warnings. A tidy project may show few or none.
- To score with your team's model, commit `.skimlint/model.json` (from `skimlint init .`); the server uses
  the nearest one above each file, else its built-in model.
