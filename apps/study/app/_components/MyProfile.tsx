'use client';

import { useEffect, useState } from 'react';
import type { ShapeModel } from 'skimlint';
import type { ReadingProfile } from '../../lib/reading';
import { encodeShare } from '../../lib/share';
import { loadState, PROFILE_AFTER, saveState, type StudyState } from '../../lib/client-store';
import { ShareCard } from './ShareCard';

interface Computed {
  profile: ReadingProfile;
  model: ShapeModel;
}

function download(model: ShapeModel) {
  const blob = new Blob([JSON.stringify(model, null, 2) + '\n'], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'skimlint-personal-model.json';
  link.click();
  URL.revokeObjectURL(link.href);
}

export function MyProfile({ mode }: { mode: 'local' | 'hosted' }) {
  const [state, setState] = useState<StudyState | null>(null);
  const [computed, setComputed] = useState<Computed | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const saved = loadState();
    setState(saved);
    const votes = saved.votes.map((stored) => stored.vote);
    if (votes.length < PROFILE_AFTER) return;
    fetch('/api/reading-profile', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ votes }),
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? `server said ${response.status}`);
        setComputed(data as Computed);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)));
  }, []);

  if (!state) return null;
  const answered = state.votes.length;

  if (answered < PROFILE_AFTER) {
    return (
      <div className="stack">
        <h1>Your reading profile</h1>
        <p className="lead">
          It appears after {PROFILE_AFTER} answers; {PROFILE_AFTER - answered} to go.
        </p>
        <a href="/">Continue voting →</a>
        {mode === 'hosted' && answered > 0 && (
          <>
            <h2>Count your votes in the shared model</h2>
            <Submit state={state} onSubmitted={(next) => setState(next)} />
          </>
        )}
      </div>
    );
  }

  const profile = computed?.profile;
  const share = profile
    ? encodeShare({ n: profile.n, consistency: profile.consistency, top: profile.top.map(({ label, direction }) => ({ label, direction })) })
    : '';
  const maxStrength = Math.max(0.01, ...(profile?.top.map((trait) => trait.strength) ?? []));

  return (
    <div className="stack">
      <h1>Your reading profile</h1>
      <p className="lead">
        Based on your {answered} answers, compared with the default model. It sharpens as you keep voting.{' '}
        <a href="/">Keep voting →</a>
      </p>
      {error && <div className="error">{error}</div>}
      {!profile && !error && <p className="muted">Working it out…</p>}

      {profile && (
        <>
          <div className="stats">
            <div className="card">
              <div className="stat">{profile.n}</div>
              <div className="muted">answers in the fit (skips and repeats left out)</div>
            </div>
            <div className="card">
              <div className="stat">{profile.consistency === null ? '–' : `${Math.round(profile.consistency * 100)}%`}</div>
              <div className="muted">
                {profile.consistency === null ? 'consistency appears after a repeated pair' : 'agreement with yourself on repeated pairs'}
              </div>
            </div>
          </div>

          <div className="card stack">
            <h2 style={{ margin: 0 }}>What matters most to you</h2>
            {profile.top.length ? (
              <ul className="traits">
                {profile.top.map((trait) => (
                  <li className="trait" key={trait.key}>
                    <span>{trait.label}</span>
                    <span className="muted">{trait.direction === 'more' ? 'bothers you more' : 'bothers you less'}</span>
                    <div className="bar">
                      <div style={{ width: `${Math.round((100 * trait.strength) / maxStrength)}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p>So far you read code much like the default model.</p>
            )}
          </div>

          <h2>Use it in your editor</h2>
          <div className="card stack">
            <p style={{ margin: 0 }}>
              Your personal model is the default model with your own weights. Save it as <code>.skimlint/model.json</code> in a
              repository, and skimlint (CLI, editor, Claude Code plugin) scores code the way you read it.
            </p>
            <div className="row">
              <button onClick={() => download(computed!.model)}>Download personal model</button>
            </div>
          </div>

          <h2>Share</h2>
          <ShareCard data={{ n: profile.n, consistency: profile.consistency, top: profile.top }} />
          <div className="row">
            <a href={`/share?d=${share}`} target="_blank" rel="noreferrer">Open the share page</a>
            <button
              onClick={() => {
                void navigator.clipboard?.writeText(`${location.origin}/share?d=${share}`);
              }}
            >
              Copy link
            </button>
          </div>
        </>
      )}

      <h2>Count your votes in the shared model</h2>
      {mode === 'hosted' ? (
        <Submit state={state} onSubmitted={(next) => setState(next)} />
      ) : (
        <div className="card">
          Your {answered} answers are saved in <code>data/votes/{state.rater}/</code>. Commit that folder and open a pull
          request, and they count in the next training run.
        </div>
      )}
    </div>
  );
}

interface SignedIn {
  login: string;
  rater: string;
}

/** Hosted mode: consent, GitHub sign-in, then the new votes go to the study repo as a pull request. */
function Submit({ state, onSubmitted }: { state: StudyState; onSubmitted: (next: StudyState) => void }) {
  const [user, setUser] = useState<SignedIn | null | undefined>(undefined);
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<{ busy?: boolean; error?: string; details?: string[]; pr?: string }>({});

  useEffect(() => {
    fetch('/api/me')
      .then((response) => response.json())
      .then((data: { user: SignedIn | null }) => setUser(data.user))
      .catch(() => setUser(null));
  }, []);

  const fresh = state.votes.filter((stored) => stored.vote.seq > state.submittedSeq && stored.ticket);

  async function submit() {
    if (!user) return;
    setStatus({ busy: true });
    const votes = fresh.map((stored) => ({ vote: { ...stored.vote, rater: user.rater }, ticket: stored.ticket }));
    const profile = {
      ...(state.profile ?? { v: 1, languages: { daily: [], used: [], never: [] }, at: new Date().toISOString() }),
      rater: user.rater,
      consent: true,
    };
    try {
      const response = await fetch('/api/submit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ votes, profile }),
      });
      const data = await response.json();
      if (!response.ok) return setStatus({ error: data.error, details: data.details });
      const submittedSeq = Math.max(state.submittedSeq, ...fresh.map((stored) => stored.vote.seq));
      const next = { ...state, submittedSeq, profile: { ...profile } };
      saveState(next);
      onSubmitted(next);
      setStatus({ pr: data.pr.url });
    } catch (cause) {
      setStatus({ error: cause instanceof Error ? cause.message : String(cause) });
    }
  }

  return (
    <div className="card stack">
      <p style={{ margin: 0 }}>
        Submitting signs you in with GitHub (identity only) and commits your answers to the public study repository as a
        pull request under your handle. Your handle, profile, choices and timings become public there (CC BY 4.0).
      </p>
      <label className="row">
        <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
        <span>I agree that my GitHub handle, profile, choices and timings are published.</span>
      </label>
      {user === undefined ? null : user === null ? (
        <div className="row">
          <button disabled={!consent} onClick={() => (location.href = '/api/auth/login?next=/me')}>
            Sign in with GitHub
          </button>
        </div>
      ) : (
        <div className="row">
          <span className="muted">Signed in as @{user.login}</span>
          <button className="primary" disabled={!consent || !fresh.length || status.busy} onClick={() => void submit()}>
            {fresh.length ? `Submit ${fresh.length} answers` : 'Nothing new to submit'}
          </button>
        </div>
      )}
      {status.pr && (
        <div>
          Thank you. Your pull request: <a href={status.pr}>{status.pr}</a>
        </div>
      )}
      {status.error && (
        <div className="error">
          {status.error}
          {status.details && (
            <ul className="plain">
              {status.details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
