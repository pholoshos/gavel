import type { BuiltArgument, JudgeVerdict, Motion, Tone, TurnRecord } from '../types'
import type { VenueRules } from '../content/venues'
import type { Competitor } from '../types'

export interface JudgeRequest {
  motion: Motion
  rules: VenueRules
  author: Competitor
  rival: Competitor
  argument: BuiltArgument
  /** The opponent's previous turn, or null in the opening speech. */
  rivalLast: TurnRecord | null
  round: number
  /** Fact ids the author has already burned this match. */
  usedFacts: string[]
  crowd: number
  mood: Tone
  /** Seconds the speaker consumed. Drives the stalling penalty. */
  timeUsed: number
  /** Seed so the heuristic path is replayable; the LLM path ignores it. */
  rngSeed: string
}

/**
 * The seam that makes an LLM judge, a heuristic judge, and (later) a server-authoritative
 * judge interchangeable. Everything upstream of the match reducer only knows this shape.
 */
export interface JudgeResolver {
  readonly id: string
  readonly label: string
  score(request: JudgeRequest): Promise<JudgeVerdict>
}

export const clamp = (value: number, min = 0, max = 100): number => Math.min(max, Math.max(min, value))
