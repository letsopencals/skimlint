import { createVerify, generateKeyPairSync } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { appJwt, GitHubApp, type Fetch } from '../lib/github';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

interface Call {
  method: string;
  path: string;
  body: any;
  auth: string;
}

/** An in-memory stand-in for the parts of the GitHub REST API the app uses. */
function mockGitHub(initial: { refs: Record<string, string>; pulls?: { number: number; head: string; html_url: string }[] }) {
  const refs = { ...initial.refs };
  const pulls = [...(initial.pulls ?? [])];
  const calls: Call[] = [];
  let counter = 0;

  const fetch: Fetch = async (input, init) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const auth = new Headers(init?.headers).get('authorization') ?? '';
    const path = url.pathname + url.search;
    calls.push({ method, path, body, auth });
    const reply = (status: number, data: unknown) => new Response(JSON.stringify(data), { status });

    if (method === 'POST' && path === '/app/installations/42/access_tokens') {
      return reply(201, { token: 'inst-token', expires_at: '2099-01-01T00:00:00Z' });
    }
    if (!auth.endsWith('inst-token')) return reply(401, { message: 'Bad credentials' });

    const repo = '/repos/org/votes';
    let match: RegExpMatchArray | null;
    if (method === 'GET' && (match = path.match(/^\/repos\/org\/votes\/git\/ref\/heads\/(.+)$/))) {
      const sha = refs[match[1]];
      return sha ? reply(200, { object: { sha } }) : reply(404, { message: 'Not Found' });
    }
    if (method === 'POST' && path === `${repo}/git/refs`) {
      refs[body.ref.replace('refs/heads/', '')] = body.sha;
      return reply(201, {});
    }
    if (method === 'PATCH' && (match = path.match(/^\/repos\/org\/votes\/git\/refs\/heads\/(.+)$/))) {
      refs[match[1]] = body.sha;
      return reply(200, {});
    }
    if (method === 'GET' && (match = path.match(/^\/repos\/org\/votes\/git\/commits\/(.+)$/))) {
      return reply(200, { tree: { sha: `tree-of-${match[1]}` } });
    }
    if (method === 'POST' && path === `${repo}/git/trees`) return reply(201, { sha: `tree-${++counter}` });
    if (method === 'POST' && path === `${repo}/git/commits`) return reply(201, { sha: `commit-${++counter}` });
    if (method === 'GET' && path.startsWith(`${repo}/pulls?`)) {
      const head = decodeURIComponent(url.searchParams.get('head') ?? '').split(':')[1];
      return reply(200, pulls.filter((pull) => pull.head === head));
    }
    if (method === 'POST' && path === `${repo}/pulls`) {
      const pull = { number: 100 + pulls.length, head: body.head, html_url: `https://github.example/org/votes/pull/${100 + pulls.length}` };
      pulls.push(pull);
      return reply(201, pull);
    }
    return reply(404, { message: `no mock for ${method} ${path}` });
  };
  return { fetch, calls, refs, pulls };
}

const files = [
  { path: 'data/votes/gh-octocat/20261207T100000Z.jsonl', content: '{"v":1}\n' },
  { path: 'data/votes/gh-octocat/profile.json', content: '{}\n' },
];
const prText = { title: 'Votes from @octocat', body: 'body' };

function app(fetch: Fetch) {
  return new GitHubApp({
    apiUrl: 'https://api.github.example', appId: '7', privateKey, installationId: '42', repo: 'org/votes', baseBranch: 'main', fetch,
  });
}

describe('appJwt', () => {
  it('signs an RS256 token for the app that verifies with its public key', () => {
    const now = new Date('2026-12-07T10:00:00Z');
    const [header, payload, signature] = appJwt('7', privateKey, now).split('.');
    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${header}.${payload}`);
    expect(verifier.verify(publicKey, Buffer.from(signature, 'base64url'))).toBe(true);
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
    expect(claims.iss).toBe('7');
    expect(claims.iat).toBe(now.getTime() / 1000 - 60);
    expect(claims.exp - claims.iat).toBe(600);
  });
});

describe('GitHubApp.submit', () => {
  let github: ReturnType<typeof mockGitHub>;
  beforeEach(() => {
    github = mockGitHub({ refs: { main: 'base-sha' } });
  });

  it('creates the branch from main, commits both files in one commit and opens a PR', async () => {
    const result = await app(github.fetch).submit('votes/gh-octocat', files, 'votes: 1 from @octocat', prText);

    expect(github.calls[0]).toMatchObject({ method: 'POST', path: '/app/installations/42/access_tokens' });
    expect(github.calls[0].auth).toMatch(/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/);
    const createRef = github.calls.find((call) => call.method === 'POST' && call.path.endsWith('/git/refs'));
    expect(createRef?.body).toEqual({ ref: 'refs/heads/votes/gh-octocat', sha: 'base-sha' });

    const tree = github.calls.find((call) => call.path.endsWith('/git/trees'));
    expect(tree?.body.base_tree).toBe('tree-of-base-sha');
    expect(tree?.body.tree.map((entry: { path: string }) => entry.path)).toEqual(files.map((file) => file.path));
    const commit = github.calls.find((call) => call.path.endsWith('/git/commits'));
    expect(commit?.body.parents).toEqual(['base-sha']);

    expect(github.refs['votes/gh-octocat']).toBe(result.commit);
    expect(result.pr).toEqual({ number: 100, url: 'https://github.example/org/votes/pull/100', created: true });
    const pr = github.calls.find((call) => call.method === 'POST' && call.path.endsWith('/pulls'));
    expect(pr?.body).toMatchObject({ head: 'votes/gh-octocat', base: 'main', title: 'Votes from @octocat' });
  });

  it('adds a commit on top of the open PR branch instead of opening another PR', async () => {
    github = mockGitHub({
      refs: { main: 'base-sha', 'votes/gh-octocat': 'earlier-commit' },
      pulls: [{ number: 7, head: 'votes/gh-octocat', html_url: 'https://github.example/org/votes/pull/7' }],
    });
    const result = await app(github.fetch).submit('votes/gh-octocat', files, 'votes: 1 from @octocat', prText);

    expect(result.pr).toEqual({ number: 7, url: 'https://github.example/org/votes/pull/7', created: false });
    expect(github.calls.some((call) => call.method === 'POST' && call.path.endsWith('/pulls'))).toBe(false);
    expect(github.calls.some((call) => call.method === 'POST' && call.path.endsWith('/git/refs'))).toBe(false);
    expect(github.calls.find((call) => call.path.endsWith('/git/commits'))?.body.parents).toEqual(['earlier-commit']);
    expect(github.refs['votes/gh-octocat']).toBe(result.commit);
  });

  it('resets a leftover branch to main when its PR was already merged or closed', async () => {
    github = mockGitHub({ refs: { main: 'base-sha', 'votes/gh-octocat': 'merged-commit' } });
    const result = await app(github.fetch).submit('votes/gh-octocat', files, 'votes', prText);

    const reset = github.calls.find((call) => call.method === 'PATCH' && call.body?.force === true);
    expect(reset?.body.sha).toBe('base-sha');
    expect(github.calls.find((call) => call.path.endsWith('/git/commits'))?.body.parents).toEqual(['base-sha']);
    expect(result.pr.created).toBe(true);
  });

  it('reuses the installation token across submissions', async () => {
    const client = app(github.fetch);
    await client.submit('votes/gh-a', files, 'votes', prText);
    await client.submit('votes/gh-b', files, 'votes', prText);
    expect(github.calls.filter((call) => call.path.endsWith('/access_tokens'))).toHaveLength(1);
  });

  it('fails with the API status when the base branch is missing', async () => {
    github = mockGitHub({ refs: {} });
    await expect(app(github.fetch).submit('votes/gh-octocat', files, 'votes', prText)).rejects.toMatchObject({ status: 404 });
  });
});
