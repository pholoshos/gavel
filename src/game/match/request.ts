import type { MatchState } from '../types'
import type { Venue } from '../content/venues'
import type { JudgeRequest } from '../judge/types'
import { competitor, opponentOf } from './state'

/**
 * Assembles what a bench needs from nothing but public match state. The heuristic resolver,
 * the LLM resolver and a future server judge all receive this same object, which is what
 * makes them interchangeable at runtime.
 */
export function judgeRequest(state: MatchState, venue: Venue): JudgeRequest | null {
  const argument = state.pending
  if (!argument) return null
  const authorSeat = state.active
  const rivalSeat = opponentOf(authorSeat)
  const author = competitor(state, authorSeat)
  const rival = competitor(state, rivalSeat)
  const rivalLast = [...state.log].reverse().find((t) => t.argument.seat === rivalSeat) ?? null

  return {
    motion: state.motion,
    rules: venue.rules,
    author,
    rival,
    argument,
    rivalLast,
    round: state.round,
    usedFacts: [...state.usedFacts[authorSeat]],
    crowd: state.crowd,
    mood: state.mood,
    timeUsed: Math.max(0, state.turnSeconds - state.clock),
    rngSeed: `${state.motion.seed}:j${state.log.length}`,
  }
}
