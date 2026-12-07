import { spawn } from 'node:child_process';
import { describe, expect, it } from 'vitest';

/** Minimal JSON-RPC client over stdio, enough to drive the server like an editor would. */
function client() {
  const proc = spawn(process.execPath, ['--import', 'tsx', 'src/lsp/server.ts', '--stdio'], { stdio: ['pipe', 'pipe', 'inherit'] });
  let buf = Buffer.alloc(0);
  const waiters: { match: (m: any) => boolean; resolve: (m: any) => void }[] = [];
  proc.stdout.on('data', (chunk: Buffer) => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      const head = buf.indexOf('\r\n\r\n');
      if (head === -1) return;
      const len = Number(/Content-Length: (\d+)/.exec(buf.subarray(0, head).toString())?.[1]);
      if (buf.length < head + 4 + len) return;
      const msg = JSON.parse(buf.subarray(head + 4, head + 4 + len).toString());
      buf = buf.subarray(head + 4 + len);
      const i = waiters.findIndex((w) => w.match(msg));
      if (i >= 0) waiters.splice(i, 1)[0].resolve(msg);
    }
  });
  const send = (m: object) => {
    const body = JSON.stringify({ jsonrpc: '2.0', ...m });
    proc.stdin.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
  };
  const wait = (match: (m: any) => boolean) => new Promise<any>((resolve) => waiters.push({ match, resolve }));
  return { send, wait, kill: () => proc.kill() };
}

const ugly = [
  'export function messy(items: Item[], m: M, x: X): number {',
  ...Array.from({ length: 70 }, (_, i) =>
    '  '.repeat(1 + (i % 6)) + `if (a${i} && b${i} || c${i}) { r = q ? w(e(t(y(u)))) : z ? v : n ? m(o[p], k[l]) : j; s.x.y.z(a, b, c, d, e, f, g, h) }`,
  ),
  '  return r;',
  '}',
  '',
  'export function tidy(a: number): number {',
  '  const b = a + 1;',
  '',
  '  return b * 2;',
  '}',
].join('\n');

describe('language server', () => {
  it('publishes a diagnostic on the hard unit only, and explains it on hover', async () => {
    const c = client();
    try {
      c.send({ id: 1, method: 'initialize', params: { processId: null, rootUri: null, capabilities: {} } });
      const init = await c.wait((m) => m.id === 1);
      expect(init.result.capabilities.hoverProvider).toBe(true);
      c.send({ method: 'initialized', params: {} });
      const uri = 'file:///tmp/skimlint-lsp-test/messy.ts';
      c.send({ method: 'textDocument/didOpen', params: { textDocument: { uri, languageId: 'typescript', version: 1, text: ugly } } });
      const diag = await c.wait((m) => m.method === 'textDocument/publishDiagnostics');
      expect(diag.params.diagnostics).toHaveLength(1);
      const d = diag.params.diagnostics[0];
      expect(d.range.start.line).toBe(0);
      // Positions must fit a 32-bit int (JetBrains parses them as Java int) and end at the real line end.
      expect(d.range.end.character).toBe(ugly.split('\n')[0].length);
      expect(d.severity).toBe(2); // warning: above p99
      expect(d.source).toBe('skimlint');
      expect(d.message).toMatch(/Hard to scan/);

      c.send({ id: 2, method: 'textDocument/hover', params: { textDocument: { uri }, position: { line: 0, character: 3 } } });
      const hover = await c.wait((m) => m.id === 2);
      expect(hover.result.contents.value).toMatch(/badness/);
      c.send({ id: 3, method: 'textDocument/hover', params: { textDocument: { uri }, position: { line: 75, character: 3 } } });
      expect((await c.wait((m) => m.id === 3)).result).toBeNull();
    } finally {
      c.kill();
    }
  }, 30000);
});
