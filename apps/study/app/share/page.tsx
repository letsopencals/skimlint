import { decodeShare } from '../../lib/share';
import { ShareCard } from '../_components/ShareCard';

export default async function SharePage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const data = decodeShare((await searchParams).d);
  return (
    <main className="page stack">
      {data ? <ShareCard data={data} /> : <p>This share link is incomplete.</p>}
      <p>
        <a href="/">Try it yourself</a>: compare two functions and pick the one that reads better.
      </p>
    </main>
  );
}
