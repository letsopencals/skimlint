import type { ShareData } from '../../lib/share';

/** The reading profile's headline as a card: what a voter shares. */
export function ShareCard({ data }: { data: ShareData }) {
  return (
    <div className="share-card">
      <h2>My code reading profile</h2>
      <div className="tagline">
        {data.n} side-by-side choices
        {data.consistency !== null ? ` · ${Math.round(data.consistency * 100)}% consistent with myself` : ''}
      </div>
      {data.top.length ? (
        <ol>
          {data.top.map((trait) => (
            <li key={trait.label}>
              <span className={trait.direction}>{trait.direction === 'more' ? 'Bothers me more' : 'Bothers me less'}</span>{' '}
              than most: {trait.label}
            </li>
          ))}
        </ol>
      ) : (
        <p>I read code much like the default model.</p>
      )}
      <div className="tagline" style={{ margin: '16px 0 0' }}>skimlint study: which of two functions reads better?</div>
    </div>
  );
}
