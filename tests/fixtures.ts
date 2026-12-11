import { DEFAULT_AVATAR } from '../src/game/content/avatars'
import { VENUE_BY_TIER, type Venue } from '../src/game/content/venues'
import { generateMotion } from '../src/game/content/topics'
import { createMatch, type CompetitorSpec } from '../src/game/match/state'
import { clip } from '../src/game/match/compose'
import type { BuiltArgument, JudgeVerdict, MatchState, Stats, Tone } from '../src/game/types'

export const makeStats = (over: Partial<Stats> = {}): Stats => ({
  logic: 3,
  charisma: 3,
  composure: 3,
  research: 3,
  ...over,
})

export interface FixtureSpec {
  stats?: Partial<Stats>
  factIds?: string[]
  counterIds?: string[]
  styleIds?: string[]
  name?: string
}

export function makeSpec(seat: 'home' | 'away', over: FixtureSpec = {}): CompetitorSpec {
  return {
    seat,
    name: over.name ?? (seat === 'home' ? 'Player' : 'Rival'),
    stats: makeStats(over.stats),
    loadout: {
      factIds: over.factIds ?? ['f1-hallway', 'f1-clubvote', 'f1-receipts'],
      counterIds: over.counterIds ?? ['c-herring'],
      styleIds: over.styleIds ?? ['s-measured'],
    },
    avatar: { ...DEFAULT_AVATAR },
    personaId: seat === 'away' ? 'dani' : null,
  }
}

export interface Fixture {
  state: MatchState
  venue: Venue
  motion: ReturnType<typeof generateMotion>
}

/** A classroom match by default: the slice's arena, with a fixed seed so failures reproduce. */
export function makeFixture(tier = 1, seed = 'fixture:seed', home: FixtureSpec = {}, away: FixtureSpec = {}): Fixture {
  const venue = VENUE_BY_TIER[tier]
  const motion = generateMotion(tier, seed)
  return {
    venue,
    motion,
    state: createMatch({
      motion,
      venue,
      seed,
      home: { ...makeSpec('home', home), seat: 'home' },
      away: { ...makeSpec('away', away), seat: 'away' },
    }),
  }
}

export function argument(over: Partial<BuiltArgument> = {}): BuiltArgument {
  const text = over.text ?? 'The mechanism is simple: the ledger already shows the cost falling.'
  return {
    id: over.id ?? 'home-test-1',
    seat: over.seat ?? 'home',
    intent: over.intent ?? 'open',
    text,
    clips: over.clips ?? [clip(text)],
    headline: over.headline ?? 'The mechanism is simple',
    template: over.template ?? null,
    factIds: over.factIds ?? [],
    tone: (over.tone ?? 'measured') as Tone,
    round: over.round ?? 1,
  }
}

/** A bench verdict for reducer tests, where the point is the state transition, not the prose. */
export function verdict(over: Partial<JudgeVerdict> = {}): JudgeVerdict {
  return {
    scores: { alignment: 60, validity: 60, rebuttal: 50, delivery: 55 },
    evidence: 8,
    crowdSwing: 2,
    selfComposure: 0,
    rivalComposure: 3,
    fallacies: [],
    flags: [],
    comment: 'Noted.',
    coaching: 'Keep going.',
    ...over,
  }
}
