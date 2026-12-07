'use client';

import { useEffect, useState } from 'react';
import type { AiShare, Profile, Years } from 'skimlint';
import { CODE_THEMES, languageName, loadState, saveState, type CodeThemeId, type StudyState } from '../../lib/client-store';

type Familiarity = 'daily' | 'used' | 'never';
const FAMILIARITY: { id: Familiarity; label: string }[] = [
  { id: 'daily', label: 'daily' },
  { id: 'used', label: 'have used' },
  { id: 'never', label: 'never' },
];
const YEARS: Years[] = ['0-2', '3-5', '6-10', '10+'];
const EDITORS = ['JetBrains IDE', 'VS Code', 'Cursor', 'Vim / Neovim', 'Emacs', 'Zed', 'Other'];
const AI: { id: AiShare; label: string }[] = [
  { id: 'none', label: 'none' },
  { id: 'some', label: 'some' },
  { id: 'most', label: 'most' },
];

function Segmented<T extends string>(props: { options: { id: T; label: string }[]; value?: T; onChange: (value?: T) => void }) {
  return (
    <span className="seg">
      {props.options.map((option) => (
        <button
          type="button"
          key={option.id}
          className={props.value === option.id ? 'on' : ''}
          aria-pressed={props.value === option.id}
          onClick={() => props.onChange(props.value === option.id ? undefined : option.id)}
        >
          {option.label}
        </button>
      ))}
    </span>
  );
}

/** The 30-second profile. Every field is optional; "Skip" keeps whatever was filled in so far. */
export function ProfileForm({ mode, languages }: { mode: 'local' | 'hosted'; languages: string[] }) {
  const [state, setState] = useState<StudyState | null>(null);
  const [familiarity, setFamiliarity] = useState<Record<string, Familiarity | undefined>>({});
  const [years, setYears] = useState<Years | undefined>();
  const [editor, setEditor] = useState('');
  const [codeTheme, setCodeTheme] = useState<CodeThemeId>('jetbrains-dark');
  const [aiShare, setAiShare] = useState<AiShare | undefined>();
  const [warning, setWarning] = useState('');

  useEffect(() => {
    const saved = loadState();
    if (mode === 'local' && !saved.rater.startsWith('local-')) {
      location.href = '/';
      return;
    }
    setState(saved);
    const profile = saved.profile;
    if (profile) {
      const known: Record<string, Familiarity> = {};
      for (const level of ['daily', 'used', 'never'] as const) for (const code of profile.languages[level]) known[code] = level;
      setFamiliarity(known);
      setYears(profile.years);
      setEditor(profile.editor ?? '');
      setAiShare(profile.aiShare);
    }
    setCodeTheme(saved.codeTheme);
  }, [mode]);

  if (!state) return null;

  async function finish() {
    const byLevel = (level: Familiarity) => languages.filter((code) => familiarity[code] === level);
    const profile: Profile = {
      v: 1,
      rater: state!.rater,
      languages: { daily: byLevel('daily'), used: byLevel('used'), never: byLevel('never') },
      ...(years ? { years } : {}),
      ...(editor ? { editor } : {}),
      theme: codeTheme,
      ...(aiShare ? { aiShare } : {}),
      // Local voters agreed on the start page; hosted voters agree when they submit.
      consent: mode === 'local',
      at: new Date().toISOString(),
    };
    const next: StudyState = { ...state!, profile, profileDone: true, codeTheme };
    if (!saveState(next)) setWarning('This browser blocks storage, so your answers will be lost when you close the tab.');
    if (mode === 'local') {
      const response = await fetch('/api/profile', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ rater: state!.rater, profile }),
      });
      if (!response.ok) return setWarning('Could not save the profile to disk.');
    }
    location.href = '/';
  }

  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        void finish();
      }}
    >
      <div className="card stack">
        <div className="field">
          <span>Languages</span>
          <small className="note">You will see all of them, including ones you never used.</small>
        </div>
        <div className="langs">
          {languages.map((code) => (
            <div key={code} style={{ display: 'contents' }}>
              <span>{languageName(code)}</span>
              <Segmented options={FAMILIARITY} value={familiarity[code]} onChange={(value) => setFamiliarity((known) => ({ ...known, [code]: value }))} />
            </div>
          ))}
        </div>
      </div>

      <div className="card stack">
        <label className="field">
          <span>Years writing code</span>
          <Segmented options={YEARS.map((id) => ({ id, label: id }))} value={years} onChange={setYears} />
        </label>
        <label className="field">
          <span>Editor you read code in most</span>
          <select value={editor} onChange={(event) => setEditor(event.target.value)}>
            <option value="">(not saying)</option>
            {EDITORS.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Colour theme for the code here</span>
          <Segmented options={CODE_THEMES.map((theme) => ({ id: theme.id, label: theme.label }))} value={codeTheme} onChange={(value) => setCodeTheme(value ?? 'jetbrains-dark')} />
        </label>
        <label className="field">
          <span>How much of your code does an AI write?</span>
          <Segmented options={AI} value={aiShare} onChange={setAiShare} />
        </label>
      </div>

      {warning && <div className="error">{warning}</div>}
      <div className="row">
        <button className="primary" type="submit">Continue to voting</button>
        <button type="button" onClick={() => void finish()}>Skip</button>
      </div>
    </form>
  );
}
