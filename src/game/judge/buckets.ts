import type { JudgeFlag, ScoreCard } from '../types'

/**
 * What the bench actually reacted to. Every verdict collapses to exactly one bucket, and the
 * bucket is the key into the authored reply table — so the line the chair speaks is written in
 * advance, pre-renderable to an MP3, and identical on every replay of the same speech.
 *
 * Order matters: discipline comes before quality. A fallacy inside an otherwise strong turn is
 * still the thing the chair will say out loud.
 */
export type BenchBucket =
  | 'off-topic'
  | 'countered'
  | 'fallacy'
  | 'self-contradiction'
  | 'inadmissible'
  | 'phantom-fact'
  | 'reused-fact'
  | 'stalling'
  | 'no-evidence'
  | 'strong-evidence'
  | 'strong-rebuttal'
  | 'weak-rebuttal'
  | 'crowd-pleaser'
  | 'poor-delivery'
  | 'credit-alignment'
  | 'credit-validity'
  | 'credit-rebuttal'
  | 'credit-delivery'
  | 'warn-alignment'
  | 'warn-validity'
  | 'warn-rebuttal'
  | 'warn-delivery'
  | 'mixed'
  | 'solid'

const AXIS = ['alignment', 'validity', 'rebuttal', 'delivery'] as const
export type ScoreAxis = (typeof AXIS)[number]

/** The axis carrying the turn, and the one losing it. */
export function bestAxis(scores: ScoreCard): ScoreAxis {
  return AXIS.reduce((best, key) => (scores[key] > scores[best] ? key : best), AXIS[0])
}

export function worstAxis(scores: ScoreCard): ScoreAxis {
  return AXIS.reduce((worst, key) => (scores[key] < scores[worst] ? key : worst), AXIS[0])
}

export function bucketFor(scores: ScoreCard, flags: JudgeFlag[]): BenchBucket {
  const has = (flag: JudgeFlag) => flags.includes(flag)

  if (has('off-topic')) return 'off-topic'
  if (has('countered')) return 'countered'
  if (has('fallacy')) return 'fallacy'
  if (has('self-contradiction')) return 'self-contradiction'
  if (has('inadmissible')) return 'inadmissible'
  if (has('unequipped-fact')) return 'phantom-fact'
  if (has('reused-fact')) return 'reused-fact'
  if (has('stalling')) return 'stalling'
  if (scores.validity < 20) return 'no-evidence'
  if (scores.validity >= 76) return 'strong-evidence'
  if (has('strong-rebuttal')) return 'strong-rebuttal'
  if (scores.rebuttal < 40) return 'weak-rebuttal'
  if (has('crowd-pleaser')) return 'crowd-pleaser'
  if (scores.delivery < 40) return 'poor-delivery'

  const best = bestAxis(scores)
  const worst = worstAxis(scores)
  if (scores[best] >= 70) return `credit-${best}` as BenchBucket
  if (scores[worst] < 45) return `warn-${worst}` as BenchBucket
  if (Math.max(...AXIS.map((a) => scores[a])) - Math.min(...AXIS.map((a) => scores[a])) > 30) return 'mixed'
  return 'solid'
}
