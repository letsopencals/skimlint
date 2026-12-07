import type { Profile, Vote } from 'skimlint';
import type { Source } from './http';

/** Stamped on every vote as `client`. */
export const CLIENT = 'study@0.1.0';

export const CODE_THEMES = [
  { id: 'jetbrains-dark', label: 'JetBrains dark' },
  { id: 'jetbrains-light', label: 'JetBrains light' },
  { id: 'vscode-dark', label: 'VS Code dark' },
  { id: 'vscode-light', label: 'VS Code light' },
] as const;
export type CodeThemeId = (typeof CODE_THEMES)[number]['id'];

export interface StoredVote {
  vote: Vote;
  /** The server's signed ticket; empty for votes reloaded from disk in local mode (already checked there). */
  ticket: string;
  reveal?: { a: Source; b: Source };
}

/** Everything the voter's browser keeps between pages and visits. */
export interface StudyState {
  v: 1;
  /** `local-<name>` in local mode; `anonymous` in hosted mode until the voter signs in to submit. */
  rater: string;
  name: string;
  /** Local mode: the batch file this browser session writes to. */
  batch: string;
  profile: Profile | null;
  profileDone: boolean;
  votes: StoredVote[];
  /** Hosted mode: highest seq already submitted, -1 before the first submit. */
  submittedSeq: number;
  codeTheme: CodeThemeId;
}

const KEY = 'skimlint-study:v1';

export const emptyState = (): StudyState => ({
  v: 1, rater: 'anonymous', name: '', batch: '', profile: null, profileDone: false, votes: [], submittedSeq: -1,
  codeTheme: 'jetbrains-dark',
});

/** The saved state, or a fresh one when storage is empty, blocked or holds something unreadable. */
export function loadState(): StudyState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as StudyState;
    return parsed?.v === 1 ? { ...emptyState(), ...parsed } : emptyState();
  } catch {
    return emptyState();
  }
}

/** Saves the state; returns false when the browser refuses (private mode, quota), so the page can say so. */
export function saveState(state: StudyState): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearState(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing stored, nothing to clear.
  }
}

/** A batch id from the current time, matching the server's format: `20261207T141503Z`. */
export const newBatchId = () => new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

export const PROFILE_AFTER = 20;

export const LANGUAGE_NAMES: Record<string, string> = {
  php: 'PHP', ts: 'TypeScript', tsx: 'TSX (React)', js: 'JavaScript', jsx: 'JSX (React)', py: 'Python', go: 'Go',
  rs: 'Rust', java: 'Java', rb: 'Ruby', kt: 'Kotlin', cs: 'C#', swift: 'Swift', c: 'C', cpp: 'C++', scala: 'Scala',
  dart: 'Dart', ex: 'Elixir', lua: 'Lua', sh: 'Shell', vue: 'Vue', svelte: 'Svelte',
};
export const languageName = (code: string) => LANGUAGE_NAMES[code] ?? code;
