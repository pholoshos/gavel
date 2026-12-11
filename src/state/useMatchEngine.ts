import { useEffect, useMemo, useRef } from 'react'
import { useGavel } from './store'
import { needsScoring } from '../game/match/reducer'
import { judgeRequest } from '../game/match/request'
import { createAIDebater, type OpponentController } from '../game/match/ai'
import { chairCut, stallSpeech } from '../game/match/timeout'
import { OBJECTION_LINES } from '../game/content/rhetoric'
import { personaById } from '../game/content/personas'
import { loadVoiceIndex, speakAs, speakSequenceAs, stopSpeech } from '../game/audio'
import { voiceForSeat, BENCH as BENCH_VOICE } from '../game/content/voices'
import { INTRO_LINES, PROMOTION_LINES, RESULT_LINES, DRAW_LINES, SPOTLIGHT_LINES, pickLine } from '../game/content/script'
import type { VoiceId } from '../game/content/script'
import type { MatchState, SeatId, WinPath } from '../game/types'

/** How often the rival is asked whether it wants the floor. Sub-second so interruptions feel live. */
const INTERRUPT_POLL_MS = 340
/** Seconds the bench's note on the rival's turn stays up without a click. */
const AUTO_DISMISS_MS = 2800

/**
 * Drives a match from outside the reducer: real time, the opponent controller, and the judge.
 * Nothing here knows how scoring works — it only decides *when* a turn ends and hands the
 * public state to whoever is judging. That is the same shape a networked match would need,
 * which is why a remote transport can replace the controller without touching this loop.
 */
export function useMatchEngine(): void {
  const match = useGavel((s) => s.match)
  const screen = useGavel((s) => s.screen)
  const mode = useGavel((s) => s.mode)
  const venue = useGavel((s) => s.venue)
  const rivalId = useGavel((s) => s.rival?.id ?? null)
  const voice = useGavel((s) => s.voice)

  /**
   * Solo only. Online, the clock, the rival, the bench and the chair all live in one process that is not
   * this one, and a second copy of any of them here would be a player arguing with the referee.
   */
  const running = screen === 'arena' && !!match && mode === 'solo'
  /** Which is to say: everything below is a driver, and this alone is not. Both modes speak. */
  const voicing = screen === 'arena' && !!match
  const phase = match?.phase ?? 'briefing'
  const active = match?.active ?? 'home'

  const scored = useRef<Set<string>>(new Set())
  const spokenFor = useRef<Set<string>>(new Set())
  const turnKey = useRef<string | null>(null)

  const controller = useMemo<OpponentController | null>(() => {
    const persona = rivalId ? personaById(rivalId) : null
    return persona ? createAIDebater(persona, { thinkMs: 900 }) : null
  }, [rivalId])

  useEffect(() => {
    if (phase === 'briefing') {
      scored.current.clear()
      spokenFor.current.clear()
      turnKey.current = null
    }
  }, [phase])

  // Which lines were actually rendered is needed before the first speech, and silence is an acceptable
  // answer: an absent voice pack must not look like a failure inside a match.
  useEffect(() => {
    void loadVoiceIndex()
    return () => stopSpeech()
  }, [])

  // 1. The clock. Dispatched at ~15Hz: enough for a typewriter reveal, cheap enough that the
  //    React overlay never fights the canvas for frame time.
  useEffect(() => {
    if (!running || (phase !== 'speech' && phase !== 'reveal')) return
    let frame = 0
    let last = performance.now()
    let carry = 0
    const step = (now: number) => {
      frame = requestAnimationFrame(step)
      const dt = Math.min(0.25, (now - last) / 1000)
      last = now
      carry += dt
      if (carry < 0.066) return
      useGavel.getState().act({ type: 'tick', dt: carry })
      carry = 0
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [running, phase])

  // 2. The rival composing its speech.
  useEffect(() => {
    const state = useGavel.getState().match
    if (!running || !controller || !state) return
    if (state.phase !== 'speech' || state.active !== 'away') return
    const key = `${state.motion.seed}:${state.log.length}:away`
    if (turnKey.current === key) return
    turnKey.current = key
    let cancelled = false
    void controller.takeTurn({ state, seat: 'away' }).then((argument) => {
      if (cancelled) return
      const now = useGavel.getState().match
      if (!now || now.phase !== 'speech' || now.active !== 'away') return
      useGavel.getState().act({ type: 'submit', argument })
    })
    return () => {
      cancelled = true
    }
  }, [running, controller, phase, active, match?.log.length])

  // 3. The rival deciding whether to interrupt the player's speech, and the chair policing relevance.
  useEffect(() => {
    const state = useGavel.getState().match
    if (!running || !state || state.phase !== 'reveal' || state.pending === null) return
    const speaker = state.active
    const poll = () => {
      const now = useGavel.getState().match
      if (!now || now.phase !== 'reveal' || !now.pending || now.interrupt) return
      const cut = chairCut(now)
      if (cut) {
        spokenFor.current.add(turnId(now, 'chair'))
        useGavel.getState().act({ type: 'cut', line: cut })
        return
      }

      const said = now.pending.text.slice(0, Math.floor(now.revealChars))
      if (speaker !== 'home' || !venue.rules.objections || !controller) return
      const call = controller.considerInterrupt({ state: now, seat: 'away' }, said)
      void Promise.resolve(call).then((interrupt) => {
        const then = useGavel.getState().match
        if (!interrupt || !then || then.phase !== 'reveal' || then.interrupt) return
        useGavel.getState().act({ type: 'object', by: 'away', fallacy: interrupt.fallacy, counterId: interrupt.counterId })
      })
    }
    poll()
    const timer = window.setInterval(poll, INTERRUPT_POLL_MS)
    return () => window.clearInterval(timer)
  }, [running, controller, venue.rules.chairInterrupts, venue.rules.objections, phase, active])

  // 4. The bench. `needsScoring` is derived from state, so this never has to guess when a speech ends.
  useEffect(() => {
    const state = useGavel.getState().match
    if (!running || !state || state.phase !== 'reveal' || !state.pending) return
    if (!needsScoring(state)) return
    const id = state.pending.id
    if (scored.current.has(id)) return
    scored.current.add(id)
    const request = judgeRequest(state, venue)
    if (!request) return
    void useGavel.getState().resolver.score(request).then((verdict) => {
      const now = useGavel.getState().match
      if (!now || now.phase !== 'reveal' || now.pending?.id !== id) return
      useGavel.getState().act({ type: 'resolve', verdict })
    })
  }, [running, venue, match?.revealChars, match?.clock, match?.interrupt, phase])

  // 5. A composed speaker's turn closes itself; the player's note stays up until they read it.
  useEffect(() => {
    if (!running || phase !== 'verdict') return
    const state = useGavel.getState().match
    if (!state || state.winner) return
    const author = state.log[state.log.length - 1]?.argument.seat
    if (author !== 'away') return
    const timer = window.setTimeout(() => useGavel.getState().dismissVerdict(), AUTO_DISMISS_MS)
    return () => window.clearTimeout(timer)
  }, [running, phase])

  // 6. Running out of time still has to produce a speech, or the loop has no exit.
  useEffect(() => {
    const state = useGavel.getState().match
    if (!running || !state || state.phase !== 'speech' || state.clock > 0) return
    const draft = useGavel.getState().draft
    const typed = draft.mode === 'free' ? draft.freeText : ''
    useGavel.getState().act({ type: 'submit', argument: stallSpeech(state, state.active, venue.tier, { freeText: typed, factIds: draft.factIds }) })
  }, [running, venue.tier, phase, match?.clock])

  /**
   * 7. The cast. Every line spoken here is either a rendered clip or a synthesised one, chosen by the
   * words themselves, so nothing has to be told which voice pack exists. The effect reruns on every
   * state change and dedupes through `spokenFor`, keyed by the same turn identity the reducer uses —
   * a phase you sit through cannot be spoken twice, and a replay of the same match speaks the same
   * sentences in the same order.
   */
  useEffect(() => {
    if (!voicing || !match) return
    if (voice.muted || voice.volume <= 0) return
    const rivalVoice = voiceForSeat(rivalId ?? null)
    const speakerFor = (seat: SeatId): VoiceId => (seat === 'home' ? 'player' : rivalVoice)

    if (match.phase === 'briefing' && !spokenFor.current.has(turnId(match, 'intro'))) {
      spokenFor.current.add(turnId(match, 'intro'))
      void speakAs(BENCH_VOICE, pick(INTRO_LINES, `${match.motion.seed}:intro`), voice.volume, voice.synthFallback)
      return
    }

    if (match.phase === 'reveal' && match.pending && !spokenFor.current.has(turnId(match, 'say'))) {
      spokenFor.current.add(turnId(match, 'say'))
      const speaker = speakerFor(match.active)
      void speakSequenceAs(speaker, match.pending.clips, voice.volume, voice.synthFallback, echoedVoice(speaker, rivalVoice))
      return
    }

    // The chair cuts in on its own rule, so the interruption is heard before the ruling is.
    if (match.interrupt && !spokenFor.current.has(turnId(match, 'cut'))) {
      spokenFor.current.add(turnId(match, 'cut'))
      const line = match.interrupt.origin === 'chair'
        ? match.interrupt.label
        : pick(OBJECTION_LINES, `${match.motion.seed}:obj:${match.interrupt.round}`)
      void speakAs(speakerFor(match.interrupt.by), line, voice.volume, voice.synthFallback)
      return
    }

    if (match.phase === 'verdict' && match.lastVerdict && !spokenFor.current.has(turnId(match, 'ruling'))) {
      spokenFor.current.add(turnId(match, 'ruling'))
      const author = match.log[match.log.length - 1]?.argument.seat ?? match.active
      const bench = match.lastVerdict.comment
      const tail = match.spotlight === author ? pick(SPOTLIGHT_LINES, `${match.motion.seed}:spot`) : null
      void (async () => {
        await speakAs(BENCH_VOICE, bench, voice.volume, voice.synthFallback)
        if (tail) await speakAs(BENCH_VOICE, tail, voice.volume, voice.synthFallback)
      })()
      return
    }

    if (match.phase === 'finished' && !spokenFor.current.has(turnId(match, 'result'))) {
      spokenFor.current.add(turnId(match, 'result'))
      const line = resultLine(match)
      void (async () => {
        await speakAs(BENCH_VOICE, line, voice.volume, voice.synthFallback)
        const promoted = useGavel.getState().profile.tierReached
        if (match.winner && !spokenFor.current.has(`promote:${promoted}`)) {
          spokenFor.current.add(`promote:${promoted}`)
          const next = PROMOTION_LINES[Math.min(PROMOTION_LINES.length, promoted) - 1]
          if (next) await speakAs(BENCH_VOICE, pick(next, `${match.motion.seed}:promote`), voice.volume, voice.synthFallback)
        }
      })()
    }
  }, [voicing, match, voice, rivalId])
}

function turnId(state: MatchState, kind: string): string {
  return `${state.motion.seed}:${state.log.length}:${state.active}:${kind}`
}

/** The voice a quoted span belongs to: the person being answered, not the person speaking. */
const echoedVoice = (speaker: VoiceId, rivalVoice: VoiceId): VoiceId => (speaker === 'player' ? rivalVoice : 'player')

/** Deterministic variant pick: the same match always sounds the same, in the same order. */
const pick = (list: string[], seed: string): string => pickLine(list, seed)

/** The closing sentence of a match, chosen by how it was actually decided. */
function resultLine(state: MatchState): string {
  const path: WinPath = state.winPath ?? 'decision'
  if (!state.winner) return pick(DRAW_LINES, `${state.motion.seed}:draw`)
  const outcome = state.winner === 'home' ? 'win' : 'loss'
  return pick(RESULT_LINES[outcome][path], `${state.motion.seed}:result:${path}`)
}
