import { createSign } from 'node:crypto';

export type Fetch = typeof fetch;

export interface GitHubAppOptions {
  apiUrl: string;
  appId: string;
  privateKey: string;
  installationId: string;
  /** `owner/name` of the repo that collects votes. */
  repo: string;
  baseBranch: string;
  fetch?: Fetch;
  now?: () => Date;
}

export interface FileToCommit {
  path: string;
  content: string;
}

export interface SubmitResult {
  branch: string;
  commit: string;
  pr: { number: number; url: string; created: boolean };
}

export class GitHubError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

const b64url = (input: string | Buffer) => Buffer.from(input).toString('base64url');

/** The app's own JWT (RS256), valid for nine minutes and backdated a minute against clock drift. */
export function appJwt(appId: string, privateKey: string, now = new Date()): string {
  const issuedAt = Math.floor(now.getTime() / 1000) - 60;
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = b64url(JSON.stringify({ iat: issuedAt, exp: issuedAt + 600, iss: appId }));
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${payload}`);
  return `${header}.${payload}.${b64url(signer.sign(privateKey))}`;
}

/**
 * Commits a voter's batch to the vote repo as a GitHub App: one branch and one open pull request per voter,
 * a new commit on that branch for every later batch.
 */
export class GitHubApp {
  private readonly fetch: Fetch;
  private readonly now: () => Date;
  private token: { value: string; expires: number } | null = null;

  constructor(private readonly options: GitHubAppOptions) {
    this.fetch = options.fetch ?? fetch;
    this.now = options.now ?? (() => new Date());
  }

  private async call<T>(method: string, path: string, body?: unknown, auth?: string): Promise<{ status: number; data: T }> {
    const response = await this.fetch(`${this.options.apiUrl}${path}`, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': 'skimlint-study',
        authorization: auth ?? `Bearer ${await this.installationToken()}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    const data = (text ? JSON.parse(text) : null) as T;
    return { status: response.status, data };
  }

  private async ok<T>(method: string, path: string, body?: unknown): Promise<T> {
    const { status, data } = await this.call<T>(method, path, body);
    if (status >= 300) {
      const message = (data as { message?: string } | null)?.message ?? '';
      throw new GitHubError(`${method} ${path}: ${status} ${message}`.trim(), status);
    }
    return data;
  }

  /** An installation token, reused until five minutes before it expires. */
  async installationToken(): Promise<string> {
    const now = this.now().getTime();
    if (this.token && this.token.expires - now > 5 * 60 * 1000) return this.token.value;
    const jwt = appJwt(this.options.appId, this.options.privateKey, this.now());
    const { status, data } = await this.call<{ token: string; expires_at: string }>(
      'POST',
      `/app/installations/${this.options.installationId}/access_tokens`,
      undefined,
      `Bearer ${jwt}`,
    );
    if (status >= 300) throw new GitHubError(`installation token: ${status}`, status);
    this.token = { value: data.token, expires: Date.parse(data.expires_at) };
    return data.token;
  }

  private get repoPath() {
    return `/repos/${this.options.repo}`;
  }

  /** The commit a branch points at, or null when the branch doesn't exist. */
  async branchHead(branch: string): Promise<string | null> {
    const { status, data } = await this.call<{ object: { sha: string } }>('GET', `${this.repoPath}/git/ref/heads/${branch}`);
    if (status === 404) return null;
    if (status >= 300) throw new GitHubError(`read branch ${branch}: ${status}`, status);
    return data.object.sha;
  }

  async openPullRequest(branch: string): Promise<{ number: number; html_url: string } | null> {
    const owner = this.options.repo.split('/')[0];
    const head = encodeURIComponent(`${owner}:${branch}`);
    const pulls = await this.ok<{ number: number; html_url: string }[]>('GET', `${this.repoPath}/pulls?state=open&head=${head}`);
    return pulls[0] ?? null;
  }

  /**
   * Makes `branch` ready for a new commit. With an open PR it stays as it is; otherwise it is created from (or
   * reset to) the base branch, so a voter's next PR doesn't carry an old, already-merged history.
   */
  async prepareBranch(branch: string, hasOpenPr: boolean): Promise<string> {
    const head = await this.branchHead(branch);
    if (head && hasOpenPr) return head;
    const base = await this.branchHead(this.options.baseBranch);
    if (!base) throw new GitHubError(`base branch ${this.options.baseBranch} not found`, 404);
    if (head) {
      await this.ok('PATCH', `${this.repoPath}/git/refs/heads/${branch}`, { sha: base, force: true });
    } else {
      await this.ok('POST', `${this.repoPath}/git/refs`, { ref: `refs/heads/${branch}`, sha: base });
    }
    return base;
  }

  /** One commit adding or replacing `files` on top of `parent`, then the branch moved to it. */
  async commitFiles(branch: string, parent: string, files: FileToCommit[], message: string): Promise<string> {
    const parentCommit = await this.ok<{ tree: { sha: string } }>('GET', `${this.repoPath}/git/commits/${parent}`);
    const tree = await this.ok<{ sha: string }>('POST', `${this.repoPath}/git/trees`, {
      base_tree: parentCommit.tree.sha,
      tree: files.map((file) => ({ path: file.path, mode: '100644', type: 'blob', content: file.content })),
    });
    const commit = await this.ok<{ sha: string }>('POST', `${this.repoPath}/git/commits`, {
      message,
      tree: tree.sha,
      parents: [parent],
    });
    await this.ok('PATCH', `${this.repoPath}/git/refs/heads/${branch}`, { sha: commit.sha, force: false });
    return commit.sha;
  }

  /** Commits the batch and opens the voter's PR, or adds the commit to the one already open. */
  async submit(branch: string, files: FileToCommit[], message: string, pr: { title: string; body: string }): Promise<SubmitResult> {
    const open = await this.openPullRequest(branch);
    const parent = await this.prepareBranch(branch, Boolean(open));
    const commit = await this.commitFiles(branch, parent, files, message);
    if (open) return { branch, commit, pr: { number: open.number, url: open.html_url, created: false } };
    const created = await this.ok<{ number: number; html_url: string }>('POST', `${this.repoPath}/pulls`, {
      title: pr.title,
      body: pr.body,
      head: branch,
      base: this.options.baseBranch,
      maintainer_can_modify: true,
    });
    return { branch, commit, pr: { number: created.number, url: created.html_url, created: true } };
  }
}
