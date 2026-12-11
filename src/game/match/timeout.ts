import type { BuiltArgument, MatchState, SeatId, Tone } from '../types'
import { composeBuilt, composeFreeText } from './compose'
import { CHAIR_INTERRUPT_LINES, PREMISE_FRAMES } from '../content/rhetoric'
import { mentionsAny } from '../judge/analyze'
import { styleById } from '../content/cards'
import { VENUE_BY_TIER } from '../content/venues'
import { Rng } from '../rng'

/** Characters the room must hear before the chair will intervene about relevance. */
const CHAIR_FUSE = 110
/** Spoken instead of padding: a runner-out-of-time turn still has to produce a speech. */
const STALL_NOTE = 'I am out of time, so I will leave the record to speak for itself rather than pad the silence.'

/**
 * The turn the clock takes off you.
 *
 * This lives beside the reducer rather than in the render loop because two different processes have to
 * reach for it: a player's own browser when their timer runs out mid-sentence, and the authoritative
 * server when a socket goes quiet. Written here, an abandoned online turn is settled by the same words
 * and the same scoring path as an abandoned solo one — and the clip keys come out identical, so the room
 * hears the line rather than a synthesised imitation of it.
 */
export function stallSpeech(
  state: MatchState,
  seat: SeatId = state.active,
  tier: number = state.motion.tier,
  draft?: { freeText?: string; factIds?: string[] },
): BuiltArgument {
  const tone = (state[seat].loadout.styleIds.map((id) => styleById(id)?.tone).filter(Boolean)[0] ?? state.mood) as Tone
  const carried = (draft?.factIds ?? []).filter((id) => state[seat].loadout.factIds.includes(id)).slice(0, 2)
  const typed = (draft?.freeText ?? '').trim()
  if (seat === 'home') {
    if (typed.length > 20) return composeFreeText('home', state.round, typed, tone, carried)
    return composeFreeText('home', state.round, STALL_NOTE, tone, carried)
  }
  const rng = new Rng(`${state.motion.seed}:timeout:${state.log.length}:${tier}`)
  return composeBuilt('away', state.round, state.motion, {
    stance: state.away.side,
    premiseId: rng.pick(PREMISE_FRAMES).id,
    factIds: [],
    tone: state.mood,
  })
}

/**
 * Whether the chair cuts a drifting speaker off, and the words it uses. Null when the venue has no such
 * rule or the speech has not drifted: a strict room polices relevance, a loose one lets a bad turn finish.
 */
export function chairCut(state: MatchState): string | null {
  if (state.phase !== 'reveal' || !state.pending || state.interrupt) return null
  if (!VENUE_BY_TIER[state.motion.tier]?.rules.chairInterrupts) return null
  const spoken = state.pending.text.slice(0, Math.floor(state.revealChars))
  if (spoken.length < CHAIR_FUSE) return null
  if (mentionsAny(spoken, state.motion.keyTerms).length) return null
  if (mentionsAny(state.pending.text, state.motion.keyTerms).length) return null
  return new Rng(`${state.motion.seed}:chair:${state.log.length}`).pick(CHAIR_INTERRUPT_LINES)
}

/** Seconds the room still needs to hear this speech out, which is how long the server arms its timer. */
export function revealSeconds(state: MatchState): number {
  if (state.phase !== 'reveal' || !state.pending) return 0
  const remaining = Math.max(0, state.pending.text.length - state.revealChars)
  const spoken = remaining / Math.max(1, state.deliveryRate)
  return state.pending.intent === 'closing' ? spoken / 0.7 : spoken
}
