import type { Profile, Vote } from 'skimlint';
import type { FileToCommit } from './github';

/** The files one submission adds: the batch as JSONL and the voter's latest profile. */
export function submissionFiles(rater: string, batch: string, votes: Vote[], profile: Profile): FileToCommit[] {
  const dir = `data/votes/${rater}`;
  return [
    { path: `${dir}/${batch}.jsonl`, content: votes.map((vote) => JSON.stringify(vote)).join('\n') + '\n' },
    { path: `${dir}/profile.json`, content: JSON.stringify(profile, null, 2) + '\n' },
  ];
}

export function pullRequestText(login: string, votes: Vote[], repo: string): { commit: string; pr: { title: string; body: string } } {
  const decisive = votes.filter((vote) => vote.choice === 'a' || vote.choice === 'b').length;
  return {
    commit: `votes: ${votes.length} from @${login}`,
    pr: {
      title: `Votes from @${login}`,
      body: [
        `Study votes from @${login}, submitted through the study app.`,
        '',
        `- ${votes.length} answers in this batch (${decisive} decisive)`,
        `- The voter agreed that their handle, choices and timings are public in ${repo}.`,
        '',
        'Later batches from the same voter are added to this pull request. The vote-check workflow reports on the batch.',
      ].join('\n'),
    },
  };
}
