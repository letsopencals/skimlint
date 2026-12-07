import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { agentMessage, previousVersion, reviewEdit } from '../src/agent/feedback.js';
import { DEFAULT_MODEL, loadModel } from '../src/model/model.js';

const model = loadModel(DEFAULT_MODEL);

const legacyBad = [
  'export function legacy(items: Item[], m: M, x: X): number {',
  ...Array.from({ length: 60 }, (_, i) => '  '.repeat(1 + (i % 6)) + `if (a${i} && b${i} || c${i}) { r = q ? w(e(t(y(u)))) : z ? v : n ? m(o[p], k[l]) : j; s.x.y.z(a, b, c, d, e, f, g, h) }`),
  '  return r;',
  '}',
].join('\n');

const tidy = ['export function tidy(a: number): number {', '  const b = a + 1;', '', '  return b * 2;', '}'].join('\n');

const messy = legacyBad.replace('legacy(', 'messy(');

function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'skimlint-agent-'));
  const git = (...a: string[]) => execFileSync('git', a, { cwd: dir, stdio: 'ignore' });
  git('init', '-q');
  git('config', 'user.email', 't@t');
  git('config', 'user.name', 't');
  return { dir, git };
}

describe('agent feedback', () => {
  it('ignores untouched legacy code, flags a new hard-to-scan function', () => {
    const { dir, git } = repo();
    const file = join(dir, 'a.ts');
    writeFileSync(file, `${legacyBad}\n\n${tidy}\n`);
    git('add', '.');
    git('commit', '-qm', 'init');

    expect(reviewEdit(file, model, previousVersion(file))).toEqual([]); // nothing changed

    writeFileSync(file, `${legacyBad}\n\n${tidy}\n\n${messy}\n`);
    const findings = reviewEdit(file, model, previousVersion(file), 'a.ts');
    expect(findings.map((f) => f.header)).toEqual(['export function messy(items: Item[], m: M, x: X): number {']);
    expect(findings[0].status).toBe('new');
    expect(findings[0].hints.length).toBeGreaterThan(0);
    expect(agentMessage(findings, model)).toMatch(/Refactor these functions/);
  });

  it('flags an existing function that got clearly worse', () => {
    const { dir, git } = repo();
    const file = join(dir, 'b.ts');
    writeFileSync(file, `${tidy.replace('tidy', 'grows')}\n`);
    git('add', '.');
    git('commit', '-qm', 'init');
    writeFileSync(file, `${messy.replace('export function messy(items: Item[], m: M, x: X): number {', 'export function grows(a: number): number {')}\n`);
    const findings = reviewEdit(file, model, previousVersion(file));
    expect(findings).toHaveLength(1);
    expect(findings[0].status).toBe('worse');
  });

  it('the hook command speaks Claude Code hook JSON', () => {
    const { dir } = repo();
    const file = join(dir, 'c.ts');
    writeFileSync(file, `${messy}\n`);
    const input = JSON.stringify({ hook_event_name: 'PostToolUse', tool_name: 'Write', tool_input: { file_path: file }, cwd: dir });
    const res = spawnSync(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'hook'], { input, encoding: 'utf8' });
    expect(res.status).toBe(0);
    const out = JSON.parse(res.stdout);
    expect(out.decision).toBe('block');
    expect(out.reason).toMatch(/hard for a human to scan/);
    const quiet = spawnSync(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'hook'], { input, encoding: 'utf8', env: { ...process.env, SKIMLINT_HOOK: 'off' } });
    expect(quiet.stdout).toBe('');
  }, 30000);
});
