import { mode } from '../../lib/config';
import { corpus } from '../../lib/corpus';
import { ProfileForm } from '../_components/ProfileForm';

export const dynamic = 'force-dynamic';

export default function ProfilePage() {
  return (
    <main className="page">
      <h1>About you</h1>
      <p className="lead">Thirty seconds, all optional. It lets the study ask whether familiarity, experience or theme change what reads well.</p>
      <ProfileForm mode={mode()} languages={corpus().languages} />
    </main>
  );
}
