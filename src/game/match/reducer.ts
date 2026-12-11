import type { BuiltArgument, FallacyType, InterruptRecord, JudgeVerdict, MatchState, SeatId, TurnRecord } from '../types'
import { counterById } from '../content/cards'
import { Rng } from '../rng'
import { TONES } from './state'
import { headlineFor, trimClips } from './compose'

export type MatchAction =
  | { type: 'begin' }
  | { type: 'submit'; argument: BuiltArgument }
  | { type: 'tick'; dt: number }
  | /** An "Objection!" raised while the other seat is mid-speech. */
    { type: 'object'; by: SeatId; fallacy: FallacyType | null; counterId: string | null }
  | { type: 'resolve'; verdict: JudgeVerdict }
  | /** Left the verdict banner -> either the answering speech or the interlude. */
    { type: 'dismiss' }
  | { type: 'continue' }
  | { type: 'resign'; by: SeatId }
  /** A venue whose chair polices relevance stops a drifting speech mid-sentence. */
  | { type: 'cut'; line: string }

/** An opening turn has nobody to beat yet, so it needs this much of a filing to count. */
const OPENING_FLOOR = 4
/** A streak this long arms the Closing Statement cinematic. */
const SPOTLIGHT_STREAK = 3
/** Crowd meter extremes that end a match outright. */
const CROWD_CEILING = 100
const CHARS_PER_WORD = 5.6
/** Composure damage a sustained objection adds on top of the judge's own reading. */
const SUSTAINED_DAMAGE = 14

const other = (seat: SeatId): SeatId => (seat === 'home' ? 'away' : 'home')

/** Cut a speech where the clock runs out, at a clause boundary rather than mid-word. */
function cutAtBoundary(text: string, chars: number): string {
  if (chars >= text.length) return text
  const head = text.slice(0, Math.max(0, chars))
  const stop = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '))
  if (stop > chars * 0.5) return head.slice(0, stop + 1).trim()
  const space = head.lastIndexOf(' ')
  return `${(space > chars * 0.5 ? head.slice(0, space) : head).trim()} —`
}

export function speechRate(state: MatchState): number {
  return state.deliveryRate * CHARS_PER_WORD
}

/**
 * Derivable so the orchestrator never holds its own idea of "the speech is over":
 * finished words, a dead clock, or an interruption that actually lands all end delivery.
 */
export function needsScoring(state: MatchState): boolean {
  if (state.phase !== 'reveal' || !state.pending) return false
  return state.revealChars >= state.pending.text.length || state.clock <= 0 || interruptStopsSpeech(state.interrupt)
}

/**
 * A sustained objection and a chair cut-off both stop the speaker; an overruled one hands the
 * floor straight back. Otherwise spamming baseless objections would be the cheapest way to
 * shorten someone else's speech, and the bench would score words nobody was allowed to say.
 */
export function interruptStopsSpeech(interrupt: InterruptRecord | null): boolean {
  if (!interrupt) return false
  return interrupt.valid || interrupt.origin === 'chair'
}

function patchSeat(state: MatchState, seat: SeatId, patch: Partial<{ composure: number; evidence: number }>): MatchState {
  return seat === 'home'
    ? { ...state, home: { ...state.home, ...patch } }
    : { ...state, away: { ...state.away, ...patch } }
}

/** Ends the match when a win condition trips; null when play continues. */
function resolveOutcome(state: MatchState): Pick<MatchState, 'phase' | 'winner' | 'winPath'> | null {
  const { home, away, crowd } = state
  if (home.composure <= 0) return { phase: 'finished', winner: 'away', winPath: 'composure' }
  if (away.composure <= 0) return { phase: 'finished', winner: 'home', winPath: 'composure' }
  if (Math.abs(crowd) >= CROWD_CEILING) {
    return { phase: 'finished', winner: crowd > 0 ? 'home' : 'away', winPath: 'crowd' }
  }
  const speechesPerSide = Math.floor(state.log.length / 2)
  if (speechesPerSide >= state.maxRounds) {
    if (home.evidence === away.evidence) {
      // Dead even on the record: the room decides. That is what the meter is for.
      const winner = crowd === 0 ? null : crowd > 0 ? 'home' : 'away'
      return { phase: 'finished', winner, winPath: 'decision' }
    }
    return { phase: 'finished', winner: home.evidence > away.evidence ? 'home' : 'away', winPath: 'evidence' }
  }
  return null
}

/**
 * A streak is measured against the rival's last turn rather than an absolute bar, so the
 * Closing Statement stays reachable in a classroom with anecdote-grade evidence and does not
 * become automatic in a summit where every card is a statute.
 */
function exchangeWon(log: TurnRecord[], author: SeatId, evidence: number): boolean {
  const prior = log.slice(0, -1)
  const foe = [...prior].reverse().find((t) => t.argument.seat !== author)
  return foe ? evidence > foe.verdict.evidence : evidence >= OPENING_FLOOR
}

/** The side that lost the last exchange opens the next round, as in a real chamber. */
function nextOpener(state: MatchState): SeatId {
  const lastPair = state.log.slice(-2)
  const gained = (seat: SeatId) =>
    lastPair.filter((t) => t.argument.seat === seat).reduce((sum, t) => sum + t.verdict.evidence, 0)
  return gained('home') <= gained('away') ? 'home' : 'away'
}

/** A sustained objection cuts the speech short, so the bench discounts what never got said. */
function applySustainedObjection(verdict: JudgeVerdict): JudgeVerdict {
  return {
    ...verdict,
    evidence: Math.round(verdict.evidence * 0.55),
    selfComposure: verdict.selfComposure - SUSTAINED_DAMAGE,
    rivalComposure: Math.round(verdict.rivalComposure * 0.5),
    flags: [...new Set([...verdict.flags, 'interrupted' as const])],
  }
}

export function matchReducer(state: MatchState, action: MatchAction): MatchState {
  switch (action.type) {
    case 'begin': {
      if (state.phase !== 'briefing') return state
      return { ...state, phase: 'speech', active: state.roundOpener, clock: state.turnSeconds, revision: state.revision + 1 }
    }

    case 'submit': {
      if (state.phase !== 'speech' || action.argument.seat !== state.active) return state
      const spotlighted = state.spotlight === state.active
      const argument: BuiltArgument =
        spotlighted && action.argument.intent !== 'closing' ? { ...action.argument, intent: 'closing' } : action.argument
      // Time spent composing is time the room will not hear you speak. Whatever does not fit
      // the remaining clock is cut here, so the bench scores the words that were actually said.
      const window = Math.max(4, state.clock)
      const fit = Math.floor(window * speechRate(state))
      const delivered = fit < argument.text.length ? cutAtBoundary(argument.text, fit) : argument.text
      const spoken: BuiltArgument =
        delivered === argument.text
          ? argument
          : { ...argument, text: delivered, clips: trimClips(argument.clips, delivered.length), headline: headlineFor(delivered) }
      return {
        ...state,
        phase: 'reveal',
        pending: spoken,
        revealChars: 0,
        clock: window,
        interrupt: null,
        revision: state.revision + 1,
      }
    }

    case 'tick': {
      if (state.phase === 'reveal' && state.pending) {
        // A Closing Statement is paced slower so the cinematic lands.
        const drain = state.pending.intent === 'closing' ? action.dt * 0.7 : action.dt
        const clock = Math.max(0, state.clock - drain)
        const revealChars = Math.min(state.pending.text.length, state.revealChars + action.dt * speechRate(state))
        return { ...state, clock, revealChars }
      }
      if (state.phase === 'speech') {
        return { ...state, clock: Math.max(0, state.clock - action.dt) }
      }
      return state
    }

    case 'object': {
      if (state.phase !== 'reveal' || !state.pending || action.by === state.active) return state
      const card = action.counterId ? counterById(action.counterId) : null
      const valid = !!action.fallacy && !!card && card.counters.includes(action.fallacy)
      const spoken = state.pending.text.slice(0, Math.floor(state.revealChars))
      const text = spoken.trim().length > 12 ? spoken : state.pending.text

      const interrupt: InterruptRecord = {
        by: action.by,
        against: state.active,
        valid,
        counterId: action.counterId,
        fallacy: action.fallacy,
        label: valid
          ? `Objection sustained — ${String(action.fallacy).replace(/-/g, ' ')}`
          : 'Objection overruled — no foundation',
        round: state.round,
        origin: 'objection',
      }

      // Freezing the reveal at the spoken prefix is what makes the bench score the words
      // actually delivered rather than the speech that was planned. An overruled objection
      // leaves the speech whole: the interrupter pays, the speaker keeps going.
      let next: MatchState = { ...state, interrupt, revision: state.revision + 1 }
      if (valid) {
        const truncated: BuiltArgument = { ...state.pending, text, headline: headlineFor(text), intent: 'objection' }
        next = { ...next, pending: truncated, revealChars: truncated.text.length }
      }
      if (!valid) {
        const blunder = Math.round(9 + state[action.by].stats.composure * 0.1)
        next = patchSeat(next, action.by, { composure: Math.max(0, next[action.by].composure - blunder) })
        next = { ...next, crowd: clampCrowd(next.crowd + (action.by === 'home' ? -5 : 5)) }
      }
      return next
    }

    case 'resolve': {
      if (state.phase !== 'reveal' || !state.pending) return state
      const author = state.active
      const rival = other(author)
      const sustained = state.interrupt && state.interrupt.valid && state.interrupt.by === rival && state.interrupt.against === author
      const verdict = sustained ? applySustainedObjection(action.verdict) : action.verdict

      const record: TurnRecord = {
        argument: state.pending,
        verdict,
        round: state.round,
        timeUsed: Math.max(0, Math.round(state.turnSeconds - state.clock)),
      }
      const streak = exchangeWon([...state.log, record], author, verdict.evidence) ? state.streak[author] + 1 : 0
      const signedCrowd = author === 'home' ? verdict.crowdSwing : -verdict.crowdSwing

      let next: MatchState = {
        ...state,
        log: [...state.log, record],
        crowd: clampCrowd(state.crowd + signedCrowd),
        usedFacts: { ...state.usedFacts, [author]: [...state.usedFacts[author], ...state.pending.factIds] },
        streak: { ...state.streak, [author]: streak },
        spotlight: streak >= SPOTLIGHT_STREAK ? author : state.spotlight === author ? null : state.spotlight,
        lastVerdict: verdict,
        pending: null,
        phase: 'verdict',
        revision: state.revision + 1,
      }
      next = patchSeat(next, author, {
        evidence: next[author].evidence + Math.max(0, verdict.evidence),
        composure: clampComposure(next[author].composure + verdict.selfComposure),
      })
      next = patchSeat(next, rival, { composure: clampComposure(next[rival].composure - verdict.rivalComposure) })

      const outcome = resolveOutcome(next)
      if (outcome) return { ...next, ...outcome, revision: next.revision + 1 }

      return { ...next, active: rival }
    }

    case 'dismiss': {
      if (state.phase !== 'verdict' || state.winner) return state
      const author = state.log[state.log.length - 1]?.argument.seat ?? state.active
      if (author === state.roundOpener) {
        return {
          ...state,
          phase: 'speech',
          active: other(author),
          clock: state.turnSeconds,
          interrupt: null,
          revision: state.revision + 1,
        }
      }
      // The room settles on its own between rounds; volatility is what makes the
      // Community Hall a different game from the Boardroom.
      const drift = Math.round(new Rng(`${state.motion.seed}:drift${state.round}`).float(-1, 1) * state.crowdVolatility * 11)
      return {
        ...state,
        phase: 'interlude',
        crowd: clampCrowd(state.crowd + drift),
        mood: TONES[(TONES.indexOf(state.mood) + 1 + state.round) % TONES.length],
        revision: state.revision + 1,
      }
    }

    case 'continue': {
      if (state.phase !== 'interlude' || state.winner) return state
      const opener = nextOpener(state)
      return {
        ...state,
        round: state.round + 1,
        roundOpener: opener,
        phase: 'speech',
        active: opener,
        clock: state.turnSeconds,
        interrupt: null,
        revision: state.revision + 1,
      }
    }

    case 'resign': {
      if (state.winner) return state
      return { ...state, phase: 'finished', winner: other(action.by), winPath: 'forfeit', revision: state.revision + 1 }
    }

    case 'cut': {
      if (state.phase !== 'reveal' || !state.pending) return state
      const spoken = state.pending.text.slice(0, Math.floor(state.revealChars))
      const text = spoken.trim().length > 24 ? spoken.trim() : state.pending.text
      const truncated: BuiltArgument = { ...state.pending, text, headline: headlineFor(text) }
      // No composure is spent here: the chair is policing the motion, not taking a side.
      const interrupt: InterruptRecord = {
        by: other(state.active),
        against: state.active,
        valid: false,
        counterId: null,
        fallacy: null,
        label: action.line,
        round: state.round,
        origin: 'chair',
      }
      return { ...state, pending: truncated, revealChars: truncated.text.length, interrupt, revision: state.revision + 1 }
    }
  }
}

const clampCrowd = (value: number): number => Math.max(-CROWD_CEILING, Math.min(CROWD_CEILING, value))
const clampComposure = (value: number): number => Math.max(0, Math.min(100, Math.round(value)))
