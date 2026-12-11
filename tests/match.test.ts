import { describe, expect, it } from 'vitest'
import { matchReducer, needsScoring, speechRate } from '../src/game/match/reducer'
import { argument, makeFixture, verdict } from './fixtures'
import type { BuiltArgument, MatchState, SeatId } from '../src/game/types'

const LONG_SPEECH = 'The ledger shows the cost falling every year of the programme. ' +
  'Nobody who read the audit still believes the overage was accidental. ' +
  'The committee voted twice and published nothing, which is itself a finding. ' +
  'So the question the room has to answer is whether the paperwork was ever meant to be read.'

/** Puts the reducer in the state the arena actually reaches: a speech mid-delivery. */
function revealing(text = LONG_SPEECH, over: Partial<BuiltArgument> = {}): MatchState {
  const { state } = makeFixture(1, 'match:reveal')
  const begun = matchReducer(state, { type: 'begin' })
  const submitted = matchReducer(begun, { type: 'submit', argument: argument({ seat: 'home', text, ...over }) })
  return matchReducer(submitted, { type: 'tick', dt: 2 })
}

function step(state: MatchState, ev: Record<SeatId, number>): MatchState {
  if (state.phase === 'finished') return state
  if (state.phase === 'briefing') return matchReducer(state, { type: 'begin' })
  if (state.phase === 'interlude') return matchReducer(state, { type: 'continue' })
  if (state.phase === 'verdict') return matchReducer(state, { type: 'dismiss' })
  if (state.phase !== 'speech') return state
  const seat = state.active
  let next = matchReducer(state, { type: 'submit', argument: argument({ id: `turn-${state.log.length}`, seat }) })
  next = matchReducer(next, { type: 'tick', dt: next.turnSeconds + 5 })
  return matchReducer(next, { type: 'resolve', verdict: verdict({ evidence: ev[seat] }) })
}

function run(state: MatchState, ev: Record<SeatId, number>, stop: (s: MatchState) => boolean, cap = 40): MatchState {
  let current = state
  for (let i = 0; i < cap && !stop(current); i++) {
    const next = step(current, ev)
    if (next === current) break
    current = next
  }
  return current
}

const never = () => false

describe('the shape of a turn', () => {
  it('opens on the round opener with a full clock', () => {
    const { state } = makeFixture(1, 'match:begin')
    const begun = matchReducer(state, { type: 'begin' })
    expect(begun.phase).toBe('speech')
    expect(begun.active).toBe(state.roundOpener)
    expect(begun.clock).toBe(state.turnSeconds)
    // A second begin must not silently refill the clock.
    expect(matchReducer(begun, { type: 'begin' })).toBe(begun)
  })

  it('hands a submitted speech to the room with nothing spoken yet', () => {
    const { state } = makeFixture(1, 'match:submit')
    const begun = matchReducer(state, { type: 'begin' })
    const short = matchReducer(begun, { type: 'submit', argument: argument({ seat: 'home', text: 'The audit names four departments.' }) })
    expect(short.phase).toBe('reveal')
    expect(short.pending?.text).toBe('The audit names four departments.')
    expect(short.revealChars).toBe(0)
    expect(short.interrupt).toBeNull()
    expect(short.revision).toBe(begun.revision + 1)
  })

  it('refuses a speech from the seat that does not hold the floor', () => {
    const { state } = makeFixture(1, 'match:seat')
    const begun = matchReducer(state, { type: 'begin' })
    expect(matchReducer(begun, { type: 'submit', argument: argument({ seat: 'away' }) })).toBe(begun)
  })

  it('cuts a speech down to the clock it actually has left', () => {
    const { state } = makeFixture(1, 'match:cutdown')
    const begun = matchReducer(state, { type: 'begin' })
    // Burn all but four seconds of composing time: the room will not hear the rest.
    const late = matchReducer(begun, { type: 'tick', dt: begun.turnSeconds - 4 })
    const submitted = matchReducer(late, { type: 'submit', argument: argument({ seat: 'home', text: LONG_SPEECH }) })
    const delivered = submitted.pending!.text
    expect(delivered.length).toBeLessThan(LONG_SPEECH.length)
    // No sentence ends inside a four-second window, so it stops at a word and says so.
    expect(delivered.endsWith(' —')).toBe(true)
    expect(LONG_SPEECH.startsWith(delivered.slice(0, -2).trim())).toBe(true)
    // The floor is four seconds even when the clock has already died, so a turn always speaks.
    expect(submitted.clock).toBeGreaterThanOrEqual(4)
  })

  it('breaks a cut speech at a clause boundary when the clock allows one', () => {
    const { state } = makeFixture(1, 'match:cutclause')
    const begun = matchReducer(state, { type: 'begin' })
    const late = matchReducer(begun, { type: 'tick', dt: begun.turnSeconds - 4 })
    const text = 'The attendance ledger doubled in a year. And then the committee published nothing at all for eleven months, which is itself a finding.'
    const delivered = matchReducer(late, { type: 'submit', argument: argument({ seat: 'home', text }) }).pending!.text
    expect(delivered).toBe('The attendance ledger doubled in a year.')
  })

  it('scores a slow closing statement so the cinematic lasts', () => {
    const open = matchReducer(revealing(), { type: 'tick', dt: 1 })
    const closing = matchReducer(
      (() => {
        const { state } = makeFixture(1, 'match:closing')
        const begun = matchReducer(state, { type: 'begin' })
        return matchReducer(begun, { type: 'submit', argument: argument({ seat: 'home', intent: 'closing' }) })
      })(),
      { type: 'tick', dt: 1 },
    )
    expect(closing.clock).toBeGreaterThan(open.clock)
  })

  it('leaves the clock alone once the speech is over', () => {
    const { state } = makeFixture(1, 'match:idle')
    expect(matchReducer(state, { type: 'tick', dt: 3 })).toBe(state)
  })
})

describe('needsScoring', () => {
  it('waits for the words, the clock, or an interruption', () => {
    const { state } = makeFixture(1, 'match:needs')
    const begun = matchReducer(state, { type: 'begin' })
    const submitted = matchReducer(begun, { type: 'submit', argument: argument({ seat: 'home', text: LONG_SPEECH }) })
    expect(needsScoring(submitted)).toBe(false)
    expect(needsScoring(matchReducer(submitted, { type: 'tick', dt: submitted.clock + 1 }))).toBe(true)
    const mid = matchReducer(submitted, { type: 'tick', dt: 2 })
    expect(needsScoring(mid)).toBe(false)
    expect(needsScoring(matchReducer(mid, { type: 'object', by: 'away', fallacy: 'red-herring', counterId: 'c-herring' }))).toBe(true)
    expect(needsScoring(matchReducer(mid, { type: 'cut', line: 'Back to the motion.' }))).toBe(true)
    // Composing is not delivery: nothing to score while the seat is still building.
    expect(needsScoring(begun)).toBe(false)
  })
})

describe('objections', () => {
  it('a grounded objection freezes the speech at what was actually said', () => {
    const mid = revealing()
    const spoken = mid.pending!.text.slice(0, Math.floor(mid.revealChars))
    const after = matchReducer(mid, { type: 'object', by: 'away', fallacy: 'red-herring', counterId: 'c-herring' })
    expect(after.interrupt).toMatchObject({ by: 'away', against: 'home', valid: true, origin: 'objection' })
    expect(after.interrupt!.label).toContain('Objection sustained')
    expect(after.pending!.text).toBe(spoken)
    expect(after.pending!.intent).toBe('objection')
    expect(after.revealChars).toBe(spoken.length)
    // A counter that does not answer this fallacy is not a counter.
    expect(matchReducer(mid, { type: 'object', by: 'away', fallacy: 'strawman', counterId: 'c-herring' }).interrupt!.valid).toBe(false)
  })

  it('an objection with nothing behind it costs the interrupter and hands the floor back', () => {
    const mid = revealing()
    const after = matchReducer(mid, { type: 'object', by: 'away', fallacy: 'strawman', counterId: null })
    expect(after.interrupt!.valid).toBe(false)
    expect(after.interrupt!.label).toContain('overruled')
    expect(after.away.composure).toBeLessThan(mid.away.composure)
    // Overruling the rival's objection pushes the room toward home.
    expect(after.crowd).toBeGreaterThan(mid.crowd)
    // The speech itself survives: no truncation, and delivery is not over.
    expect(after.pending).toBe(mid.pending)
    expect(after.revealChars).toBe(mid.revealChars)
    expect(needsScoring(after)).toBe(false)
  })

  it('nobody objects to their own speech, or to a speech that is not happening', () => {
    const mid = revealing()
    expect(matchReducer(mid, { type: 'object', by: 'home', fallacy: 'red-herring', counterId: 'c-herring' })).toBe(mid)
    const { state } = makeFixture(1, 'match:noreveal')
    const begun = matchReducer(state, { type: 'begin' })
    expect(matchReducer(begun, { type: 'object', by: 'away', fallacy: 'red-herring', counterId: 'c-herring' })).toBe(begun)
  })

  it('the chair cuts a drifting speech without costing anyone nerve', () => {
    const mid = revealing()
    const after = matchReducer(mid, { type: 'cut', line: 'The prom is not a budget hearing.' })
    expect(after.interrupt).toMatchObject({ origin: 'chair', valid: false, by: 'away', against: 'home', fallacy: null })
    expect(after.pending!.text).toBe(mid.pending!.text.slice(0, Math.floor(mid.revealChars)).trim())
    expect(after.home.composure).toBe(mid.home.composure)
    expect(after.away.composure).toBe(mid.away.composure)
    expect(after.crowd).toBe(mid.crowd)
  })
})

describe('what resolve enters on the record', () => {
  it('a sustained objection discounts the words the room never heard', () => {
    const mid = revealing()
    const objected = matchReducer(mid, { type: 'object', by: 'away', fallacy: 'red-herring', counterId: 'c-herring' })
    const after = matchReducer(objected, {
      type: 'resolve',
      verdict: verdict({ evidence: 20, selfComposure: 0, rivalComposure: 10, crowdSwing: 4 }),
    })
    const entered = after.log[after.log.length - 1].verdict
    expect(entered.evidence).toBe(Math.round(20 * 0.55))
    expect(entered.rivalComposure).toBe(5)
    expect(entered.flags).toContain('interrupted')
    expect(after.home.evidence).toBe(Math.round(20 * 0.55))
  })

  it('moves evidence, composure, crowd and used facts in the directions the design says', () => {
    const mid = revealing('The audit shows the cost and the committee knows it.', { factIds: ['f1-ledger'] })
    const after = matchReducer(mid, {
      type: 'resolve',
      verdict: verdict({ evidence: 12, crowdSwing: 6, selfComposure: -5, rivalComposure: 8 }),
    })
    expect(after.phase).toBe('verdict')
    expect(after.home.evidence).toBe(12)
    expect(after.home.composure).toBe(mid.home.composure - 5)
    expect(after.away.composure).toBe(mid.away.composure - 8)
    expect(after.crowd).toBe(mid.crowd + 6)
    expect(after.usedFacts.home).toEqual(['f1-ledger'])
    expect(after.active).toBe('away')
    expect(after.lastVerdict?.evidence).toBe(12)
    // crowdSwing is signed toward the author, so the same number pulls the meter the other way.
    const answered = matchReducer(matchReducer(after, { type: 'dismiss' }), { type: 'submit', argument: argument({ id: 'away-1', seat: 'away' }) })
    const flipped = matchReducer(answered, { type: 'resolve', verdict: verdict({ crowdSwing: 6 }) })
    expect(flipped.crowd).toBe(after.crowd - 6)
  })

  it('ends the match on nerve and on the room', () => {
    const mid = revealing()
    const rattled = { ...mid, away: { ...mid.away, composure: 2 } }
    expect(matchReducer(rattled, { type: 'resolve', verdict: verdict({ rivalComposure: 9 }) })).toMatchObject({
      phase: 'finished', winner: 'home', winPath: 'composure',
    })
    const nearlyWon = { ...mid, crowd: 99 }
    expect(matchReducer(nearlyWon, { type: 'resolve', verdict: verdict({ crowdSwing: 4 }) })).toMatchObject({
      phase: 'finished', winner: 'home', winPath: 'crowd',
    })
    // The meter is signed against home, so a room already at the extreme ends it for the rival.
    const against = { ...mid, crowd: -100 }
    expect(matchReducer(against, { type: 'resolve', verdict: verdict({ crowdSwing: 0 }) })).toMatchObject({
      phase: 'finished', winner: 'away', winPath: 'crowd',
    })
  })

  it('ends the match on the record once both sides have said their piece', () => {
    const { state } = makeFixture(1, 'match:evidence')
    const lastRound = {
      ...state,
      maxRounds: 1,
      phase: 'reveal' as const,
      pending: argument({ seat: 'home' }),
      log: [
        { argument: argument({ id: 'h1', seat: 'home' }), verdict: verdict({ evidence: 4 }), round: 1, timeUsed: 6 },
        { argument: argument({ id: 'a1', seat: 'away' }), verdict: verdict({ evidence: 2 }), round: 1, timeUsed: 6 },
      ],
      home: { ...state.home, evidence: 12 },
      away: { ...state.away, evidence: 5 },
    }
    expect(matchReducer(lastRound, { type: 'resolve', verdict: verdict({ evidence: 1 }) })).toMatchObject({
      phase: 'finished', winner: 'home', winPath: 'evidence',
    })
    const behind = matchReducer(
      { ...lastRound, home: { ...lastRound.home, evidence: 1 }, away: { ...lastRound.away, evidence: 9 } },
      { type: 'resolve', verdict: verdict({ evidence: 0 }) },
    )
    expect(behind).toMatchObject({ winner: 'away', winPath: 'evidence' })
  })

  it('hands a dead-even record to the room instead of a coin flip', () => {
    const { state } = makeFixture(1, 'match:decision')
    const full = {
      ...state,
      maxRounds: 1,
      home: { ...state.home, evidence: 7 },
      away: { ...state.away, evidence: 7 },
      crowd: 21,
      phase: 'reveal' as const,
      pending: argument({ seat: 'home' }),
      log: [
        { argument: argument({ id: 'h1', seat: 'home' }), verdict: verdict({ evidence: 3 }), round: 1, timeUsed: 6 },
        { argument: argument({ id: 'a1', seat: 'away' }), verdict: verdict({ evidence: 4 }), round: 1, timeUsed: 6 },
      ],
    }
    const after = matchReducer(full, { type: 'resolve', verdict: verdict({ evidence: 0, crowdSwing: 0 }) })
    expect(after).toMatchObject({ phase: 'finished', winPath: 'decision', winner: 'home' })
    const flat = matchReducer({ ...full, crowd: 0 }, { type: 'resolve', verdict: verdict({ evidence: 0, crowdSwing: 0 }) })
    expect(flat.winner).toBeNull()
  })

  it('forfeiting gives the match to the other seat', () => {
    const { state } = makeFixture(1, 'match:resign')
    expect(matchReducer(state, { type: 'resign', by: 'home' })).toMatchObject({ phase: 'finished', winner: 'away', winPath: 'forfeit' })
    const done = matchReducer(state, { type: 'resign', by: 'away' })
    expect(matchReducer(done, { type: 'resign', by: 'home' })).toBe(done)
  })
})

describe('the round cycle', () => {
  it('answers, then lets the room settle between rounds', () => {
    const { state } = makeFixture(2, 'match:rounds')
    const begun = matchReducer(state, { type: 'begin' })
    const first = matchReducer(begun, { type: 'submit', argument: argument({ seat: 'home' }) })
    const scored = matchReducer(first, { type: 'resolve', verdict: verdict() })
    const answered = matchReducer(scored, { type: 'dismiss' })
    expect(answered).toMatchObject({ phase: 'speech', active: 'away' })
    expect(answered.clock).toBe(state.turnSeconds)
    const second = matchReducer(answered, { type: 'submit', argument: argument({ id: 'away-1', seat: 'away' }) })
    const scoredAgain = matchReducer(second, { type: 'resolve', verdict: verdict() })
    const settled = matchReducer(scoredAgain, { type: 'dismiss' })
    expect(settled.phase).toBe('interlude')
    // Volatility is a venue rule, so the classroom and the community hall drift differently.
    expect(settled.crowd).not.toBe(scoredAgain.crowd)
    expect(settled.mood).not.toBe(scoredAgain.mood)
    const next = matchReducer(settled, { type: 'continue' })
    expect(next.round).toBe(2)
    expect(next.phase).toBe('speech')
    expect(next.roundOpener).toBe(next.active)
  })

  it('the side that lost the exchange opens the next round', () => {
    const won = run(makeFixture(2, 'match:opener').state, { home: 14, away: 2 }, (s) => s.round === 2)
    expect(won.roundOpener).toBe('away')
    const lost = run(makeFixture(2, 'match:opener2').state, { home: 2, away: 14 }, (s) => s.round === 2)
    expect(lost.roundOpener).toBe('home')
  })

  it('three won exchanges arm the Closing Statement, and the next speech takes it', () => {
    const spotlit = run(
      makeFixture(3, 'match:spotlight').state,
      { home: 10, away: 3 },
      (s) => s.spotlight === 'home' && s.phase === 'speech' && s.active === 'home',
    )
    expect(spotlit.streak.home).toBeGreaterThanOrEqual(3)
    expect(spotlit.spotlight).toBe('home')
    const shown = matchReducer(spotlit, { type: 'submit', argument: argument({ seat: 'home', intent: 'open' }) })
    expect(shown.pending?.intent).toBe('closing')
  })

  it('a lost exchange wipes the streak and the spotlight', () => {
    const spotlit = run(makeFixture(3, 'match:spotlight2').state, { home: 10, away: 3 }, (s) => s.spotlight === 'home')
    expect(spotlit.spotlight).toBe('home')
    const conceded = run(spotlit, { home: 0, away: 40 }, (s) => s.log.length >= spotlit.log.length + 2, 8)
    expect(conceded.streak.home).toBe(0)
    expect(conceded.spotlight).toBeNull()
  })

  it('plays a whole classroom match to a verdict without wedging', () => {
    const finished = run(makeFixture(1, 'match:full').state, { home: 9, away: 6 }, never, 80)
    expect(finished.phase).toBe('finished')
    expect(finished.log).toHaveLength(finished.maxRounds * 2)
    expect(finished.winner).toBe('home')
    expect(finished.winPath).toBe('evidence')
    expect(finished.home.evidence).toBeGreaterThan(finished.away.evidence)
  })

  it('keeps the speech rate the reveal and the cut both depend on', () => {
    const { state } = makeFixture(1, 'match:rate')
    expect(speechRate(state)).toBeCloseTo(state.deliveryRate * 5.6)
    // Composure is what buys words per second, at match setup rather than per turn.
    const fluent = makeFixture(1, 'match:rate', { stats: { composure: 12 } }).state
    expect(fluent.deliveryRate).toBeGreaterThan(state.deliveryRate)
    expect(speechRate(fluent)).toBeGreaterThan(speechRate(state))
  })
})
