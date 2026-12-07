import { userInfo } from 'node:os';
import { mode } from '../lib/config';
import { landingStats } from '../lib/landing';
import { Voting } from './_components/Voting';

export const dynamic = 'force-dynamic';

/** Local mode names the voter after the computer's user, so nobody has to type a name to start. */
function localName(): string {
  let name = 'me';
  try {
    name = process.env.STUDY_LOCAL_NAME ?? userInfo().username;
  } catch {
    // No user info (some containers): fall back to "me".
  }
  const clean = name.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 39);
  return clean || 'me';
}

/** The home page is the study itself: the voting tool, with a short intro over it on the first visit. */
export default function Home() {
  const { functions, projects, languages } = landingStats();
  return <Voting mode={mode()} localName={localName()} facts={{ functions, projects, languages }} />;
}
