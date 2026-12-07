'use client';

import { useEffect, useRef, useState } from 'react';

export interface IntroFacts {
  functions: number;
  projects: number;
  languages: number;
}

const SEEN_KEY = 'skimlint-study:intro-seen';
/** First-time visitors see the tool for a moment before the intro appears over it. */
const SHOW_AFTER_MS = 1200;

function seen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

function markSeen() {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Storage blocked: the intro shows again next visit, which is harmless.
  }
}

/**
 * The pitch for first-time visitors, over the blurred voting tool. Returning visitors never see it. It says what
 * the study is and why, but not what skimlint measures, so voters aren't told what to look for.
 */
export function Intro({ mode, facts, localName, onClose }: { mode: 'local' | 'hosted'; facts: IntroFacts; localName: string; onClose: () => void }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (seen()) return onClose();
    const timer = setTimeout(() => setOpen(true), SHOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    button.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Enter' || event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  function close() {
    markSeen();
    setOpen(false);
    onClose();
  }

  if (!open) return null;
  const n = (value: number) => value.toLocaleString('en-US');

  return (
    <div className="intro-backdrop" role="dialog" aria-modal="true" aria-labelledby="intro-title">
      <div className="intro">
        <div className="intro-head">
          <span className="dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="intro-path">~/skimlint — study</span>
          <span className="intro-ver">v0.1</span>
        </div>

        <div className="intro-body">
          <p className="cmd">
            <span className="prompt">$</span> skimlint study --about
          </p>
          <h1 id="intro-title">Which code would you rather read?</h1>
          <p>
            AI now writes code that passes every linter rule and is still hard to read. <b>skimlint</b> is an open-source
            tool that scores how code <em>looks</em>, in any language, and flags the functions people will struggle with.
          </p>
          <p>
            What counts as hard to read should come from developers, not from us. So: two functions from the same
            open-source project, you pick the one you would rather read. Sometimes one side is the same function rewritten
            with a single change; you&apos;ll be told after you answer. Your choices train the open model.
          </p>

          <ul className="intro-list">
            <li>
              <span className="k">keys</span>
              <span>
                <kbd>←</kbd> left · <kbd>→</kbd> right · <kbd>↓</kbd> about the same. First impression is fine.
              </span>
            </li>
            <li>
              <span className="k">account</span>
              <span>
                {mode === 'hosted'
                  ? 'None to start. Sign in with GitHub only when you submit.'
                  : `None. Local mode: votes go to data/votes/local-${localName}/ on this machine.`}
              </span>
            </li>
            <li>
              <span className="k">data</span>
              <span>Submitted votes are public in the repo, CC BY 4.0. The code is MIT.</span>
            </li>
            <li>
              <span className="k">pool</span>
              <span>
                {n(facts.functions)} functions · {facts.projects} OSS projects · {facts.languages} languages
              </span>
            </li>
          </ul>
        </div>

        <div className="intro-foot">
          <button ref={button} className="primary" onClick={close}>
            start voting <kbd>⏎</kbd>
          </button>
          <a href="/research">read the research →</a>
        </div>
      </div>
    </div>
  );
}
