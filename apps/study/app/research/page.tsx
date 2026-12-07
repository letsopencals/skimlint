import { landingStats } from '../../lib/landing';
import { PAPERS } from '../../lib/research';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Research · skimlint study' };

const REPO_URL = 'https://github.com/letsopencals/skimlint';

const QUESTIONS = [
  {
    title: 'Does layout alone predict what reads well?',
    text: 'skimlint scores code without understanding it, only from its outline on the screen. Your choices show how often that outline agrees with a person.',
  },
  {
    title: 'How much do developers agree?',
    text: 'Earlier studies found that developers judge readability very differently. With many voters on the same pairs, we can measure how far apart people really are, and whether there are groups of readers.',
  },
  {
    title: 'Does knowing the language change it?',
    text: 'You see languages you use every day and some you never touched. If shape carries the signal, familiarity should matter less than expected.',
  },
];

/** What the study is, how it works and what it builds on. The voting page links here instead of explaining. */
export default function ResearchPage() {
  const stats = landingStats();
  return (
    <main className="page">
      <h1>Which code would you rather read?</h1>
      <div className="doc-meta">
        <span>
          <b>{stats.functions.toLocaleString('en-US')}</b> functions
        </span>
        <span>
          <b>{stats.projects}</b> open-source projects
        </span>
        <span>
          <b>{stats.languages}</b> languages
        </span>
        <span>
          code <b>MIT</b> · votes <b>CC BY 4.0</b>
        </span>
      </div>
      <nav className="toc" aria-label="On this page">
        <a href="#why">why</a>
        <a href="#questions">questions</a>
        <a href="#method">method</a>
        <a href="#data">data</a>
        <a href="#papers">papers</a>
      </nav>

      <section className="prose" id="why">
        <h2>Why</h2>
        <p>
          Linters check rules. They don&apos;t check whether code is easy to read, and AI now writes a lot of code that passes
          every rule and still isn&apos;t. <b>skimlint</b> is an open-source tool that looks at code the way you see it from
          across the room, without reading a word of it, and points at the functions people will struggle with. It runs in
          the editor, in CI and inside AI coding agents, for any language.
        </p>
        <p>
          Its weights decide what counts as hard to read. They were first tuned by a small team on their own code. This study
          replaces that with the judgement of many developers on open-source code, in the open.
        </p>
      </section>

      <section id="questions">
        <h2>What is being tested</h2>
        <ol className="qlist">
          {QUESTIONS.map((question, index) => (
            <li key={question.title}>
              <span className="qn">{String(index + 1).padStart(2, '0')}</span>
              <span className="qt">{question.title}</span>
              <span className="qd">{question.text}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="prose" id="method">
        <h2>Method</h2>
        <dl className="kv">
          <dt>pairs, not scores</dt>
          <dd>You compare two functions instead of rating one. Comparisons are less noisy, and a Bradley–Terry model turns them into weights.</dd>
          <dt>same project</dt>
          <dd>Both functions come from the same repository and language, so you judge the code, not the language or the project.</dd>
          <dt>same size</dt>
          <dd>Both functions are about the same length (within a third), and at least 8 lines: size alone should not decide.</dd>
          <dt>one change</dt>
          <dd>
            About one pair in six is a function next to a copy of itself rewritten with a single change: nesting turned into
            early returns, a switch into an if-chain, a block moved into a helper, blank lines added or taken out, short names
            made descriptive, or the other way round. Each such vote answers one precise question. After you answer you are
            told which side was rewritten.
          </dd>
          <dt>shape only</dt>
          <dd>
            About one pair in five is shown with every word replaced by a bar in its syntax colour, or blurred. If people
            still choose the same way, the outline carries the signal.
          </dd>
          <dt>hidden source</dt>
          <dd>File paths, project and scores stay hidden until you answer, then the project and licence are shown.</dd>
          <dt>repeats</dt>
          <dd>Now and then a pair comes back mirrored. How often you agree with yourself tells the model how much to trust your answers.</dd>
          <dt>one person, one voice</dt>
          <dd>Someone with 3,000 votes sharpens their own profile, not the shared model: every voter counts about the same.</dd>
          <dt>a gate on training</dt>
          <dd>New weights are proposed only when they predict voters they have never seen better than the current ones, and a maintainer reviews them.</dd>
        </dl>
      </section>

      <section className="prose" id="data">
        <h2>Data</h2>
        <dl className="kv">
          <dt>code</dt>
          <dd>Permissively licensed open-source projects, pinned to a commit, credited after each answer.</dd>
          <dt>your votes</dt>
          <dd>
            Kept in your browser until you submit. Submitting signs you in with GitHub (identity only, no access to your
            repositories) and publishes your handle, a short optional profile and each choice with its timing, under CC BY 4.0.
          </dd>
          <dt>checks</dt>
          <dd>
            Batches that look automated, impossibly fast or self-contradicting are flagged before they count. Disagreeing with
            everyone else is never a reason: that is what the study is about.
          </dd>
          <dt>your own copy</dt>
          <dd>Fork the repository, run the study for your team, and train weights that match how your team reads code.</dd>
        </dl>
      </section>

      <section id="papers">
        <h2>Prior work</h2>
        <p className="lead">The results this study starts from. Each was checked against the paper.</p>
        <ul className="papers">
          {PAPERS.map((paper) => (
            <li key={paper.title}>
              <a className="paper" href={paper.url} target="_blank" rel="noreferrer">
                <span className="ref">
                  {paper.authors} · {paper.venue} · <span className="yr">{paper.year}</span>
                </span>
                <span className="title">{paper.title}</span>
                <span className="finding">{paper.finding}</span>
                <span className="us">{paper.forUs}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <div className="cta-line">
        <a href="/">← back to voting</a>
        <span className="spacer" />
        <a href={REPO_URL} target="_blank" rel="noreferrer">
          source on GitHub ↗
        </a>
      </div>
    </main>
  );
}
