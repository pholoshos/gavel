import type { AvatarConfig, Competitor, Loadout, MatchState, SeatId, Stats, Tone } from '../types'
import { Rng } from '../rng'
import type { Venue } from '../content/venues'
import type { Motion } from '../types'

export const TONES: Tone[] = ['measured', 'emotional', 'empirical', 'aggressive', 'witty', 'academic']

export interface CompetitorSpec {
  seat: SeatId
  name: string
  stats: Stats
  loadout: Loadout
  avatar: AvatarConfig
  personaId: string | null
}

export interface MatchConfig {
  motion: Motion
  venue: Venue
  home: CompetitorSpec
  away: CompetitorSpec
  seed: string
}

function competitorFrom(spec: CompetitorSpec, side: 'pro' | 'con'): Competitor {
  return {
    seat: spec.seat,
    name: spec.name,
    side,
    avatar: spec.avatar,
    stats: spec.stats,
    loadout: spec.loadout,
    // Composure is a per-match resource: Research Speed buys better facts, Composure buys survival.
    composure: Math.min(100, Math.round(60 + spec.stats.composure * 4)),
    evidence: 0,
    personaId: spec.personaId,
  }
}

/** The room's temperament for the match; it rotates during interludes. */
export function openingMood(seed: string): Tone {
  return new Rng(`${seed}:mood`).pick(TONES)
}

export function createMatch(config: MatchConfig): MatchState {
  const { venue, motion, seed } = config
  // Composure keeps a debater fluent; a rattled speaker stalls in front of the bench.
  const deliveryRate = 2.3 + config.home.stats.composure * 0.06
  // Seed-derived, so a replayed match assigns the same sides to the same seats.
  const homeSide = new Rng(`${seed}:side`).chance(0.5) ? ('pro' as const) : ('con' as const)
  const awaySide = homeSide === 'pro' ? ('con' as const) : ('pro' as const)

  return {
    phase: 'briefing',
    round: 1,
    maxRounds: venue.rules.rounds,
    active: 'home',
    clock: venue.rules.turnSeconds,
    turnSeconds: venue.rules.turnSeconds,
    crowdVolatility: venue.rules.crowdVolatility,
    roundOpener: 'home',
    crowd: 0,
    home: competitorFrom(config.home, homeSide),
    away: competitorFrom(config.away, awaySide),
    log: [],
    usedFacts: { home: [], away: [] },
    streak: { home: 0, away: 0 },
    spotlight: null,
    mood: openingMood(seed),
    motion,
    winner: null,
    winPath: null,
    notes: [`${venue.name} — ${venue.place}`, venue.twist],
    pending: null,
    revealChars: 0,
    deliveryRate,
    interrupt: null,
    lastVerdict: null,
    revision: 0,
  }
}

export function competitor(state: MatchState, seat: SeatId): Competitor {
  return seat === 'home' ? state.home : state.away
}

export function opponentOf(seat: SeatId): SeatId {
  return seat === 'home' ? 'away' : 'home'
}
