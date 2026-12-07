import { readdirSync, type Stats, statSync } from 'node:fs';
import { extname, join } from 'node:path';

/** Common source extensions. A filter on what to read, not language logic: every file is treated the same. */
export const DEFAULT_EXTENSIONS = [
  'php', 'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'vue', 'svelte', 'py', 'rb', 'go', 'rs', 'java', 'kt',
  'kts', 'scala', 'cs', 'swift', 'c', 'h', 'cc', 'cpp', 'hpp', 'm', 'dart', 'ex', 'exs', 'lua', 'sh',
  'bash', 'zsh', 'sql', 'pl', 'r', 'jl', 'clj', 'hs', 'ml', 'fs', 'groovy',
];

/** Dependency, build, cache and VCS folders: never hand-written code. */
export const IGNORED_DIRS = new Set([
  'node_modules', 'vendor', 'dist', 'build', 'out', '.git', '.hg', '.svn', 'coverage', '.next', '.nuxt',
  '.turbo', '.cache', '.parcel-cache', 'storage', 'bower_components', '__pycache__', '.venv', 'venv',
  'target', '.idea', '.vscode', 'public', '.yarn', '.pnpm-store', 'tmp', '.corpus',
]);

const GENERATED = /(\.min\.|\.d\.ts$|\.generated\.|\.pb\.|\.bundle\.|-lock\.|\.lock$)/;

/** Template files: markup with embedded code. Read only when asked (`--templates`). */
export const TEMPLATE = /\.(blade|twig|njk|hbs|handlebars|mustache|erb|ejs|jinja2?|j2|tpl|liquid)\.[a-z]+$/i;

export interface WalkOptions {
  extensions: string[];
  ignore: string[];
  templates: boolean;
}

/** One walk: its options, the normalized extension set, and the files found so far. */
interface Walk {
  opt: WalkOptions;
  extensions: Set<string>;
  found: string[];
}

function statOrNull(path: string): Stats | null {
  try {
    return statSync(path);
  } catch {
    return null;
  }
}

function isWantedFile(path: string, walker: Walk): boolean {
  if (GENERATED.test(path)) return false;
  if (!walker.opt.templates && TEMPLATE.test(path)) return false;
  return walker.extensions.has(extname(path).slice(1).toLowerCase());
}

function visitDirectory(path: string, walker: Walk): void {
  for (const name of readdirSync(path).sort()) {
    if (IGNORED_DIRS.has(name)) continue;
    const child = join(path, name);
    if (walker.opt.ignore.some((pattern) => child.includes(pattern))) continue;
    visit(child, walker);
  }
}

function visit(path: string, walker: Walk): void {
  const stats = statOrNull(path);
  if (!stats) return;
  if (stats.isDirectory()) return visitDirectory(path, walker);

  if (!stats.isFile() || stats.size > 1_000_000) return;
  if (isWantedFile(path, walker)) walker.found.push(path);
}

export function walk(root: string, opt: WalkOptions): string[] {
  const extensions = new Set(opt.extensions.map((ext) => ext.replace(/^\./, '').toLowerCase()));
  const walker: Walk = { opt, extensions, found: [] };
  visit(root, walker);
  return walker.found;
}
