import { isAbsolute, join } from 'node:path';
import { type ExtensionContext, workspace } from 'vscode';
import {
  LanguageClient,
  type LanguageClientOptions,
  type ServerOptions,
  TransportKind,
} from 'vscode-languageclient/node';

let client: LanguageClient | undefined;

export async function activate(context: ExtensionContext): Promise<void> {
  context.subscriptions.push(
    workspace.onDidChangeConfiguration(async (event) => {
      if (!event.affectsConfiguration('skimlint')) return;
      await stopClient();
      await startClient(context);
    }),
  );
  await startClient(context);
}

export function deactivate(): Promise<void> {
  return stopClient();
}

async function startClient(context: ExtensionContext): Promise<void> {
  const config = workspace.getConfiguration('skimlint');
  if (!config.get<boolean>('enable', true)) return;

  // The server is the same self-contained file the Claude Code plugin ships, copied in by scripts/build.mjs.
  const server = { module: context.asAbsolutePath(join('dist', 'skimlint-lsp.mjs')), transport: TransportKind.ipc };
  const serverOptions: ServerOptions = { run: server, debug: server };
  const clientOptions: LanguageClientOptions = {
    // skimlint reads only the character grid, so every file on disk can be scored, whatever its language.
    documentSelector: [{ scheme: 'file' }],
    initializationOptions: { modelPath: resolveModelPath(config.get<string>('modelPath', '')) },
  };

  client = new LanguageClient('skimlint', 'skimlint', serverOptions, clientOptions);
  await client.start();
}

async function stopClient(): Promise<void> {
  const running = client;
  client = undefined;
  if (running) await running.stop();
}

/** `${workspaceFolder}` and paths relative to the first workspace folder become absolute; empty stays empty. */
function resolveModelPath(setting: string): string {
  const trimmed = setting.trim();
  if (!trimmed) return '';

  const folder = workspace.workspaceFolders?.[0]?.uri.fsPath ?? '';
  const expanded = trimmed.replace('${workspaceFolder}', folder);
  return isAbsolute(expanded) || !folder ? expanded : join(folder, expanded);
}
