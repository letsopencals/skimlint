/**
 * The published work the study builds on, shown on the landing page. Every entry was checked against the paper
 * itself (title, authors, venue, year and the finding as stated); wording follows the paper's own claims.
 */
export interface Paper {
  authors: string;
  title: string;
  venue: string;
  year: number;
  url: string;
  /** What it found, in one or two plain sentences. */
  finding: string;
  /** What it means for this study. */
  forUs: string;
}

export const PAPERS: Paper[] = [
  {
    authors: 'Buse & Weimer',
    title: 'Learning a Metric for Code Readability',
    venue: 'IEEE Transactions on Software Engineering',
    year: 2010,
    url: 'https://doi.org/10.1109/TSE.2009.70',
    finding:
      '120 students each rated 100 short Java snippets. A model built only on surface features, such as line length, indentation, blank lines and identifiers, predicted their judgements about 80% of the time.',
    forUs: 'How code looks carries a real part of how readable it feels.',
  },
  {
    authors: 'Dorn',
    title: 'A General Software Readability Model',
    venue: "Master's thesis, University of Virginia",
    year: 2012,
    url: 'https://web.eecs.umich.edu/~weimerw/students/dorn-mcs-paper.pdf',
    finding:
      'Over 5,000 people rated Java, Python and CUDA code. Adding visual and spatial features (the shape of blocks, regions of syntax colour) to simple counts improved predictions, a little overall and clearly within each language.',
    forUs: 'The closest prior work: what the code looks like, measured the same way for every language.',
  },
  {
    authors: 'Scalabrino et al.',
    title: 'Automatically Assessing Code Understandability',
    venue: 'IEEE Transactions on Software Engineering',
    year: 2019,
    url: 'https://doi.org/10.1109/TSE.2019.2901468',
    finding:
      '63 developers, 121 metrics. None of the metrics, readability and complexity included, captured whether developers actually understood the code, and combining them did not get close to practical use.',
    forUs: 'No single number settles it. The study compares and ranks instead of scoring.',
  },
  {
    authors: 'Sergeyuk et al.',
    title: 'Reassessing Java Code Readability Models with a Human-Centered Approach',
    venue: 'ICPC',
    year: 2024,
    url: 'https://arxiv.org/abs/2401.14936',
    finding:
      '390 developers rated AI-generated Java snippets, about seven each. Most existing readability models barely matched them, and the developers agreed with each other only weakly.',
    forUs: 'Taste differs between people, so the study measures it per person and asks how much people agree.',
  },
  {
    authors: 'Ye, Ran, Xu & Zhou',
    title: 'The Readability Spectrum: Patterns, Issues, and Prompt Effects in LLM-Generated Code',
    venue: 'arXiv',
    year: 2026,
    url: 'https://arxiv.org/abs/2605.13280v1',
    finding:
      'Code written by language models is about as readable as human code overall, but the average hides different problems: excess complexity, redundant comments and variables, unknown APIs, meaningless blank lines.',
    forUs: 'AI code needs its own checks: it passes the linter and still reads badly.',
  },
  {
    authors: 'Shah et al.',
    title: 'When is it Better to Compare than to Score?',
    venue: 'arXiv',
    year: 2014,
    url: 'https://arxiv.org/abs/1406.6618',
    finding:
      'Comparing two items gives less noisy answers than scoring one, and is usually faster, though each answer carries less information. Models such as Bradley–Terry turn the comparisons into a scale.',
    forUs: 'That is why you pick between two functions instead of rating one from 1 to 5.',
  },
];
