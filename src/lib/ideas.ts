import type { CollectionEntry } from 'astro:content';

export type Idea = CollectionEntry<'ideas'>;
export type Vertical = CollectionEntry<'verticals'>;
export type Scores = Idea['data']['scores'];

/**
 * Idea Score — one comparable number across every idea in the database.
 * Weighted so that pain and willingness-to-pay dominate: an idea nobody
 * hurts about is not an idea, however fashionable it is.
 */
const WEIGHTS = {
  pain: 0.3,
  wtp: 0.25,
  frequency: 0.15,
  competition: 0.2,
  timing: 0.1,
} as const;

export function ideaScore(scores: Scores): number {
  const raw =
    scores.pain * WEIGHTS.pain +
    scores.wtp * WEIGHTS.wtp +
    scores.frequency * WEIGHTS.frequency +
    (6 - scores.competition) * WEIGHTS.competition +
    scores.timing * WEIGHTS.timing;

  return Math.round((raw / 5) * 100);
}

export function scoreTier(score: number): 'strong' | 'solid' | 'speculative' {
  if (score >= 78) return 'strong';
  if (score >= 62) return 'solid';
  return 'speculative';
}

export function scoreLabel(score: number): string {
  switch (scoreTier(score)) {
    case 'strong':
      return 'Strong';
    case 'solid':
      return 'Solid';
    default:
      return 'Speculative';
  }
}

/** Sort helper — highest score first. */
export function byScore(a: Idea, b: Idea): number {
  return ideaScore(b.data.scores) - ideaScore(a.data.scores);
}

export function formatPriceBand(band: [number, number]): string {
  const [low, high] = band;
  return low === high ? `$${low}/mo` : `$${low}–${high}/mo`;
}

export function formatDate(date: Date): string {
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatBuildTime(days: number): string {
  if (days <= 1) return '1 day';
  if (days < 7) return `${days} days`;
  const weeks = Math.round(days / 7);
  return weeks === 1 ? '~1 week' : `~${weeks} weeks`;
}
