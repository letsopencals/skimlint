import { redirect } from 'next/navigation';

/** The voting tool moved to the home page; old links still work. */
export default function VotePage() {
  redirect('/');
}
