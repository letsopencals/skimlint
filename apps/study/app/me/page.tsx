import { mode } from '../../lib/config';
import { MyProfile } from '../_components/MyProfile';

export const dynamic = 'force-dynamic';

export default function MePage() {
  return (
    <main className="page">
      <MyProfile mode={mode()} />
    </main>
  );
}
