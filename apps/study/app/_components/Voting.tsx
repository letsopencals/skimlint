'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Vote, VoteChoice } from 'skimlint';
import type { Source } from '../../lib/http';
import type { Pair } from '../../lib/sampler';
import { CLIENT, languageName, loadState, newBatchId, PROFILE_AFTER, saveState, type StoredVote, type StudyState } from '../../lib/client-store';
import { Intro, type IntroFacts } from './Intro';

interface Served {
  ticket: string;
  pair: Pair;
  a: { html: string; lines: number };
  b: { html: string; lines: number };
}

interface Shown extends Served {
  shownAt: number;
}

type Reveal = { a: Source; b: Source };

/** A break is suggested after this many answers in a row, or this long without one. */
const BREAK_EVERY = 40;
const BREAK_AFTER_MS = 15 * 60 * 1000;
/** How long the chosen pane stays highlighted before the next pair. */
const PICK_FLASH_MS = 160;

const nextSeq = (votes: StoredVote[]) => votes.reduce((max, stored) => Math.max(max, stored.vote.seq), -1) + 1;

/** The language of a unit, from the file extension in its id (`<repo>@<sha>:<path>#L1-9`). */
function extOf(unitId: string): string {
  const path = unitId.slice(unitId.indexOf(':') + 1, unitId.lastIndexOf('#'));
  const dot = path.lastIndexOf('.');
  return dot < 0 ? '' : path.slice(dot + 1);
}

const KEYS: Record<string, VoteChoice | 'undo'> = { ArrowLeft: 'a', ArrowRight: 'b', ArrowDown: 'same', s: 'skip', u: 'undo' };

function SourceLink({ source }: { source: Source }) {
  return source.url ? (
    <a href={source.url} target="_blank" rel="noreferrer">
      {source.repo}
    </a>
  ) : (
    <span>{source.repo}</span>
  );
}

export function Voting({ mode, localName, facts }: { mode: 'local' | 'hosted'; localName: string; facts: IntroFacts }) {
  const [state, setState] = useState<StudyState | null>(null);
  const [current, setCurrent] = useState<Shown | null>(null);
  const [picked, setPicked] = useState<VoteChoice | null>(null);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<'break' | 'profile' | 'storage' | null>(null);
  /** While the intro is up, keys don't vote and the answer clock doesn't run. */
  const [paused, setPaused] = useState(true);

  const stateRef = useRef<StudyState | null>(null);
  const busy = useRef(false);
  /** This page session's answered pairs, newest last, so undo can show a pair again. */
  const undoStack = useRef<Shown[]>([]);
  const streak = useRef({ count: 0, since: Date.now() });

  const commit = useCallback((next: StudyState) => {
    stateRef.current = next;
    setState(next);
    if (!saveState(next)) setNotice('storage');
  }, []);

  const fetchPair = useCallback(async () => {
    const now = stateRef.current!;
    setError('');
    try {
      const history = now.votes.slice(-500).map(({ vote }) => ({
        a: vote.a, b: vote.b, choice: vote.choice, kind: vote.kind, seq: vote.seq, repeatOf: vote.repeatOf, view: vote.view,
      }));
      const response = await fetch('/api/pair', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ rater: now.rater, history }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? `server said ${response.status}`);
      setCurrent({ ...(data as Served), shownAt: performance.now() });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, []);

  /**
   * Locally the voter is the person at this computer: their votes continue from disk under their user name, so
   * nobody types a name. Hosted, the voter stays anonymous in the browser until they sign in to submit.
   */
  const identify = useCallback(
    async (saved: StudyState): Promise<StudyState> => {
      if (mode !== 'local') return saved;
      // A browser that already voted under a local name keeps it; a new one takes the computer's user name.
      const name = saved.rater.startsWith('local-') ? saved.rater.slice('local-'.length) : localName;
      const response = await fetch(`/api/history?name=${encodeURIComponent(name)}`);
      const data = (await response.json()) as { rater?: string; votes?: Vote[]; profile?: StudyState['profile']; error?: string };
      if (!response.ok || !data.rater) throw new Error(data.error ?? 'could not load your votes');
      const sameVoter = saved.rater === data.rater;
      return {
        ...saved,
        rater: data.rater,
        name,
        batch: sameVoter && saved.batch ? saved.batch : newBatchId(),
        votes: (data.votes ?? []).map((vote) => ({ vote, ticket: '' })),
        profile: data.profile ?? (sameVoter ? saved.profile : null),
        profileDone: Boolean(data.profile) || (sameVoter && saved.profileDone),
      };
    },
    [mode, localName],
  );

  useEffect(() => {
    identify(loadState())
      .then((ready) => {
        commit(ready);
        return fetchPair();
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)));
  }, [identify, commit, fetchPair]);

  const resume = useCallback(() => {
    setPaused(false);
    // The pair may have loaded behind the intro: its clock starts now, when the voter can actually see it.
    setCurrent((shown) => (shown ? { ...shown, shownAt: performance.now() } : shown));
  }, []);

  const answer = useCallback(
    async (choice: VoteChoice) => {
      const now = stateRef.current;
      if (busy.current || paused || !now || !current) return;
      busy.current = true;
      setPicked(choice);
      const vote: Vote = {
        v: 1,
        rater: now.rater,
        a: current.pair.a,
        b: current.pair.b,
        choice,
        kind: current.pair.kind,
        ...(current.pair.repeatOf === undefined ? {} : { repeatOf: current.pair.repeatOf }),
        ...(current.pair.view ? { view: current.pair.view } : {}),
        ms: Math.round(performance.now() - current.shownAt),
        at: new Date().toISOString(),
        seq: nextSeq(now.votes),
        theme: now.codeTheme,
        client: CLIENT,
      };
      try {
        const response = await fetch('/api/answer', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ vote, ticket: current.ticket, batch: now.batch }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? `server said ${response.status}`);
        const stored: StoredVote = { vote: data.vote as Vote, ticket: current.ticket, reveal: data.reveal };
        const next = { ...now, votes: [...now.votes, stored] };
        commit(next);
        undoStack.current.push(current);
        setReveal(data.reveal);

        streak.current.count += 1;
        if (next.votes.length === PROFILE_AFTER) setNotice('profile');
        else if (streak.current.count % BREAK_EVERY === 0 || Date.now() - streak.current.since > BREAK_AFTER_MS) setNotice('break');

        await new Promise((resolve) => setTimeout(resolve, PICK_FLASH_MS));
        setPicked(null);
        await fetchPair();
      } catch (cause) {
        setPicked(null);
        setError(cause instanceof Error ? cause.message : String(cause));
      } finally {
        busy.current = false;
      }
    },
    [current, paused, commit, fetchPair],
  );

  const undo = useCallback(async () => {
    const now = stateRef.current;
    const previous = undoStack.current[undoStack.current.length - 1];
    const last = now?.votes[now.votes.length - 1];
    if (busy.current || paused || !now || !previous || !last) return;
    busy.current = true;
    try {
      if (mode === 'local') {
        const response = await fetch('/api/undo', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ rater: now.rater, batch: now.batch, seq: last.vote.seq }),
        });
        if (!response.ok) throw new Error('could not undo');
      }
      undoStack.current.pop();
      commit({ ...now, votes: now.votes.slice(0, -1) });
      streak.current.count = Math.max(0, streak.current.count - 1);
      setReveal(null);
      setCurrent({ ...previous, shownAt: performance.now() });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      busy.current = false;
    }
  }, [mode, paused, commit]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (paused || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;
      if (event.key === 'Escape') return setNotice(null);
      const action = KEYS[event.key];
      if (!action) return;
      event.preventDefault();
      if (action === 'undo') void undo();
      else void answer(action);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [answer, undo, paused]);

  const total = state?.votes.length ?? 0;
  const pending = mode === 'hosted' && state ? state.votes.filter((stored) => stored.vote.seq > state.submittedSeq).length : 0;
  const ext = current ? extOf(current.pair.a) : '';
  const codeTheme = state?.codeTheme ?? 'jetbrains-dark';
  const view = current?.pair.view ?? 'normal';
  const towardProfile = total >= PROFILE_AFTER ? 100 : (100 * total) / PROFILE_AFTER;

  return (
    <div className={`workbench code-${codeTheme}${paused ? ' is-paused' : ''}`}>
      <div className="wb-bar">
        <span className="wb-q">
          <span className="prompt">?</span> which would you rather read
          {ext && <span className="chip">{languageName(ext)}</span>}
          {view === 'squint' && <span className="chip view-chip">shape only: letters replaced by bars</span>}
          {view === 'blur' && <span className="chip view-chip">blurred: judge it at a glance</span>}
        </span>
        <span className="wb-progress">
          <span className="wb-count" title={`${total} answered`}>
            {String(total).padStart(3, '0')}
          </span>
          <span className="wb-track" aria-hidden="true">
            <span style={{ width: `${towardProfile}%` }} />
          </span>
          <a href="/me" className="wb-link">
            {total >= PROFILE_AFTER ? 'profile ready →' : `profile in ${PROFILE_AFTER - total}`}
          </a>
          {mode === 'hosted' && pending > 0 && (
            <a href="/me#submit" className="wb-link accent">
              submit {pending} →
            </a>
          )}
        </span>
      </div>

      {notice && (
        <div className="wb-notice" role="status">
          {notice === 'break' && <span>You have been at it a while. A short break keeps your answers sharp; nothing is lost.</span>}
          {notice === 'profile' && (
            <span>
              {PROFILE_AFTER} answers in. Your reading profile is ready: <a href="/me">open it →</a>
            </span>
          )}
          {notice === 'storage' && (
            <span>
              This browser blocks storage, so{' '}
              {mode === 'hosted' ? 'answers are lost when you close the tab.' : 'it forgets where you were (votes are on disk).'}
            </span>
          )}
          <button
            className="wb-x"
            onClick={() => {
              if (notice === 'break') streak.current = { count: 0, since: Date.now() };
              setNotice(null);
            }}
          >
            esc
          </button>
        </div>
      )}

      <div className="panes">
        {(['a', 'b'] as const).map((side) => {
          const isPicked = picked === side || picked === 'same';
          return (
            <section
              key={side}
              className={`pane view-${view}${isPicked ? ' picked' : ''}${current ? '' : ' skeleton'}`}
              aria-label={side === 'a' ? 'Left' : 'Right'}
            >
              <header className="tab">
                <span className="tab-name">
                  <span className="tab-dot" />
                  {side === 'a' ? 'left' : 'right'}
                  {ext && <span className="tab-ext">.{ext}</span>}
                </span>
                <span className="tab-meta">{current ? `${current[side].lines} lines` : ''}</span>
                <kbd className="tab-key">{side === 'a' ? '←' : '→'}</kbd>
              </header>
              <div className="body">
                {current ? (
                  <pre className="code" dangerouslySetInnerHTML={{ __html: current[side].html }} />
                ) : (
                  [62, 48, 70, 34, 56, 40, 66, 28, 52, 36].map((width, row) => (
                    <i key={row} style={{ width: `${width - (side === 'b' ? (row % 3) * 6 : 0)}%`, marginLeft: `${(row % 4) * 3}ch` }} />
                  ))
                )}
              </div>
            </section>
          );
        })}
      </div>

      <footer className="statusline">
        <div className="keys">
          <button onClick={() => void answer('a')} disabled={!current || paused}>
            <kbd>←</kbd> left
          </button>
          <button onClick={() => void answer('same')} disabled={!current || paused}>
            <kbd>↓</kbd> same
          </button>
          <button onClick={() => void answer('b')} disabled={!current || paused}>
            <kbd>→</kbd> right
          </button>
          <span className="sep" />
          <button onClick={() => void answer('skip')} disabled={!current || paused}>
            <kbd>s</kbd> skip
          </button>
          <button onClick={() => void undo()} disabled={paused}>
            <kbd>u</kbd> undo
          </button>
        </div>
        <div className="source" aria-live="polite">
          {error ? (
            <span className="error">
              {error} <button onClick={() => void fetchPair()}>retry</button>
            </span>
          ) : reveal ? (
            <>
              <span className="dim">prev pair</span>
              <SourceLink source={reveal.a.rewritten ? reveal.b : reveal.a} />
              <span className="dim">{reveal.a.license}</span>
              {(reveal.a.rewritten || reveal.b.rewritten) && (
                <span className="rewritten">
                  {reveal.a.rewritten ? 'left' : 'right'} was rewritten for the study: {reveal.a.rewritten ?? reveal.b.rewritten}
                </span>
              )}
            </>
          ) : (
            <span className="dim">the project is revealed after you answer</span>
          )}
        </div>
      </footer>

      <Intro mode={mode} facts={facts} localName={localName} onClose={resume} />
    </div>
  );
}
