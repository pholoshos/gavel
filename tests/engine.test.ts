import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAIDebater, createRivalSpec, validateLoadout, type OpponentController } from '../src/game/match/ai'
import { personaById, rivalsForTier } from '../src/game/content/personas'
import { counterById, factById, styleById } from '../src/game/content/cards'
import { matchReducer } from '../src/game/match/reducer'
import { judgeRequest } from '../src/game/match/request'
import { createResolver, heuristicJudge } from '../src/game/judge'
import { bucketFor, type BenchBucket } from '../src/game/judge/buckets'
import { BENCH_LINES, clipKeyFor, VOICE_IDS } from '../src/game/content/script'
import { BENCH as BENCH_VOICE, CAST, voiceForSeat } from '../src/game/content/voices'
import { detectFallacies } from '../src/game/judge/analyze'
import { VENUE_BY_TIER } from '../src/game/content/venues'
import { FALLACY_TEMPLATES } from '../src/game/content/rhetoric'
import { argument, makeFixture, verdict } from './fixtures'
import type { BuiltArgument, MatchState } from '../src/game/types'

const CLEAN_SPEECH =
  'The attendance ledger doubled in a year while the per-head subsidy stayed flat, which the finance ' +
  'committee minute of 14 March records without comment. The audit names four departments and two of ' +
  'them have never published a reconciliation at all.'

/**
 * Built from the shipped template rather than invented prose: what a rival actually says is a
 * FALLACY_TEMPLATES string, so the detector and the injection have to agree on that exact wording
 * or the player is handed a fallacy they can never name and the counter cards are dead weight.
 */
const FALLACY_SPEECH = `${CLEAN_SPEECH} ${FALLACY_TEMPLATES['red-herring'][0]}`

/** A seat is only legal if the controller never reaches outside its own briefcase. */
function legalFor(state: MatchState, seat: 'home' | 'away', argument: BuiltArgument) {
  const own = seat === 'home' ? state.home : state.away
  return (
    argument.seat === seat &&
    argument.factIds.every((id) => own.loadout.factIds.includes(id)) &&
    argument.factIds.every((id) => !state.usedFacts[seat].includes(id))
  )
}

describe('the opponent seam', () => {
  it('plans the same speech twice from the same position', async () => {
    const { state } = makeFixture(1, 'engine:ai')
    const view = { state: matchReducer(state, { type: 'begin' }), seat: 'away' as const }
    const debater = createAIDebater(personaById('dani')!, { thinkMs: 0 })
    const first = await debater.takeTurn(view)
    const second = await debater.takeTurn(view)
    // Determinism is what lets a replay or a server resolve a turn identically.
    expect(first.text).toBe(second.text)
    expect(first.factIds).toEqual(second.factIds)
    expect(first.intent).toBe('open')
  })

  it('only ever cites facts it carries and has not entered yet', async () => {
    const { state } = makeFixture(2, 'engine:ai2')
    const begun = matchReducer(state, { type: 'begin' })
    const debater = createAIDebater(personaById('dani')!, { thinkMs: 0 })
    const view = { state: begun, seat: 'away' as const }
    const first = await debater.takeTurn(view)
    expect(first.factIds.length).toBeGreaterThan(0)
    expect(legalFor(begun, 'away', first)).toBe(true)

    const used = {
      ...begun,
      usedFacts: { ...begun.usedFacts, away: first.factIds },
    }
    const second = await debater.takeTurn({ state: used, seat: 'away' })
    expect(second.factIds.some((id) => first.factIds.includes(id))).toBe(false)
    expect(legalFor(used, 'away', second)).toBe(true)
  })

  it('speaks through the reducer exactly like a rival built from a persona', async () => {
    const { state, venue } = makeFixture(1, 'engine:ai3')
    const debater = createAIDebater(personaById('dani')!, { thinkMs: 0 })
    let current = matchReducer(state, { type: 'begin' })
    const seat = current.active
    const spoken = await debater.takeTurn({ state: current, seat })
    current = matchReducer(current, { type: 'submit', argument: spoken })
    expect(current.phase).toBe('reveal')
    // The rival must be sayable inside the clock it was handed, or the cut hides its case.
    expect(current.pending!.text.length).toBeLessThanOrEqual(spoken.text.length)
    const scored = matchReducer(current, { type: 'resolve', verdict: verdict() })
    expect(scored.phase).toBe('verdict')
    expect(scored.log[0].argument.seat).toBe(seat)
    // Answering turn passes to the other seat, which is the whole turn cycle in one line.
    expect(scored.active).toBe(seat === 'home' ? 'away' : 'home')
    expect(judgeRequest(current, venue)).not.toBeNull()
  })

  it('interrupts only with a counter that actually answers the fallacy it names', async () => {
    const { state } = makeFixture(4, 'engine:obj')
    const begun = matchReducer(state, { type: 'begin' })
    const view = { state: { ...begun, active: 'home' as const }, seat: 'away' as const }
    // Rigour decides what it reads, aggression how soon it stands up; 0.5 keeps it off the
    // speculative blurt path so every call here is a grounded reading of the speech.
    const debater = createAIDebater({ ...personaById('dani')!, aggression: 0.5, rigour: 1 }, { thinkMs: 0 })
    expect(detectFallacies(FALLACY_SPEECH).map((h) => h.type)).toContain('red-herring')

    const calls: { fallacy: string; counterId: string }[] = []
    for (let len = 40; len <= FALLACY_SPEECH.length; len += 6) {
      const call = await debater.considerInterrupt(view, FALLACY_SPEECH.slice(0, len))
      if (call) calls.push(call)
    }
    expect(calls.length).toBeGreaterThan(0)
    for (const call of calls) {
      const card = counterById(call.counterId)
      expect(view.state.away.loadout.counterIds).toContain(call.counterId)
      expect(card?.counters, `${card?.id} cannot answer ${call.fallacy}`).toContain(call.fallacy)
    }
  })

  it('stays on its feet when a clean speech gives it nothing to name', async () => {
    const { state } = makeFixture(4, 'engine:quiet')
    const begun = { ...state, phase: 'reveal' as const, active: 'home' as const }
    const persona = { ...personaById('dani')!, aggression: 0 }
    const call = await createAIDebater(persona, { thinkMs: 0 }).considerInterrupt({ state: begun, seat: 'away' }, CLEAN_SPEECH)
    expect(call).toBeNull()
  })

  it('a remote transport drops in without the reducer knowing the difference', async () => {
    const remote: OpponentController = {
      kind: 'remote',
      takeTurn: async (view) => argument({ seat: view.seat, text: CLEAN_SPEECH, factIds: [] }),
      considerInterrupt: async () => null,
    }
    const { state } = makeFixture(1, 'engine:remote')
    let current = matchReducer(state, { type: 'begin' })
    const seat = current.active
    const turn = await remote.takeTurn({ state: current, seat })
    current = matchReducer(current, { type: 'submit', argument: turn })
    current = matchReducer(current, { type: 'tick', dt: current.turnSeconds + 5 })
    current = matchReducer(current, { type: 'resolve', verdict: verdict({ evidence: 11 }) })
    expect(current.log).toHaveLength(1)
    expect(current[seat].evidence).toBe(11)
    expect(current.active).toBe(seat === 'home' ? 'away' : 'home')
    expect(await remote.considerInterrupt({ state: current, seat: 'away' }, CLEAN_SPEECH)).toBeNull()
  })

  it('builds rivals whose cases are legal and made of cards the player can own', () => {
    for (const tier of [1, 2, 3, 4, 5, 6]) {
      for (const persona of rivalsForTier(tier)) {
        const spec = createRivalSpec(persona, tier, `engine:rival:${tier}`)
        expect(validateLoadout(spec.loadout).ok, `${persona.id} at rank ${tier}`).toBe(true)
        expect(spec.loadout.factIds.every((id) => (factById(id)?.tier ?? 99) <= tier)).toBe(true)
        expect(spec.loadout.counterIds.every((id) => (counterById(id)?.tier ?? 99) <= tier)).toBe(true)
        // Contradictory cards would trip the self-contradiction flag on every one of its turns.
        spec.loadout.factIds.forEach((id, index) => {
          const prior = spec.loadout.factIds.slice(0, index)
          const conflicts = factById(id)?.contradicts ?? []
          expect(conflicts.filter((c) => prior.includes(c))).toEqual([])
        })
        expect(createRivalSpec(persona, tier, `engine:rival:${tier}`).loadout.factIds).toEqual(spec.loadout.factIds)
      }
    }
  })
})

describe('the bench seam', () => {
  let request: ReturnType<typeof judgeRequest>

  beforeAll(() => {
    const { state, venue } = makeFixture(1, 'engine:bench')
    const begun = matchReducer(state, { type: 'begin' })
    const spoken = matchReducer(begun, { type: 'submit', argument: argument({ seat: begun.active, text: CLEAN_SPEECH }) })
    request = judgeRequest(spoken, venue)
  })

  it('runs one deterministic bench with no configuration at all', () => {
    expect(createResolver()).toBe(heuristicJudge)
    expect(heuristicJudge.label).toBe('Local bench')
  })

  it('scores the same request identically twice, because the bench has no memory', async () => {
    const once = await heuristicJudge.score(request!)
    const twice = await heuristicJudge.score(request!)
    expect(once).toEqual(twice)
    expect(once.scores.alignment).toBeGreaterThanOrEqual(0)
  })

  /**
   * The ruling is a lookup, not a generation: whatever the numbers say, the sentence the room hears
   * has to be one of the authored lines for that response. That is what lets it exist as an MP3, and
   * what makes a replay sound identical. If a comment ever fails this, a new bucket was added without
   * writing its lines, or a line was edited in two places.
   */
  it('answers only with a written line from the response table', async () => {
    const out = await heuristicJudge.score(request!)
    const bucket = bucketFor(out.scores, out.flags)
    expect(BENCH_LINES[bucket]).toContain(out.comment)
    expect(clipKeyFor(out.comment)).not.toBeNull()
  })

  it('speaks every authored line it might choose', () => {
    for (const bucket of Object.keys(BENCH_LINES) as BenchBucket[]) {
      expect(bucket.length).toBeGreaterThan(0)
      for (const line of BENCH_LINES[bucket]) expect(clipKeyFor(line)).not.toBeNull()
    }
  })

  it('ranks discipline above quality, so a punished turn is never heard as praise', () => {
    const scores = { alignment: 90, validity: 88, rebuttal: 84, delivery: 80 }
    expect(bucketFor(scores, ['fallacy'])).toBe('fallacy')
    expect(bucketFor(scores, [])).toBe('strong-evidence')
    expect(bucketFor({ alignment: 20, validity: 10, rebuttal: 5, delivery: 8 }, [])).toBe('no-evidence')
  })
})

describe('the lobby hands a legal briefcase to the arena', () => {
  let useGavel: typeof import('../src/state/store')['useGavel']

  beforeAll(async () => {
    const rows = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => rows.get(k) ?? null,
      setItem: (k: string, v: string) => void rows.set(k, v),
      removeItem: (k: string) => void rows.delete(k),
    })
    // Notices are timed in the browser; a stub clock keeps them assertable.
    vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => {} })
    useGavel = (await import('../src/state/store')).useGavel
  })

  beforeEach(() => {
    useGavel.getState().wipe()
    useGavel.setState({ notice: null, settle: null, match: null, rival: null, screen: 'venues' })
  })

  const gavel = () => useGavel.getState()

  /** Forces home to hold the floor so builder assertions do not depend on who won the toss. */
  function takeTheFloor() {
    gavel().startMatch(1)
    gavel().act({ type: 'begin' })
    const match = gavel().match!
    if (match.active !== 'home') useGavel.setState({ match: { ...match, active: 'home' } })
  }

  it('refuses an empty briefcase and sends the player back to pack it', () => {
    useGavel.setState({
      profile: { ...gavel().profile, loadout: { factIds: ['f1-hallway'], counterIds: [], styleIds: [] } },
    })
    gavel().startMatch(1)
    expect(gavel().screen).toBe('briefcase')
    expect(gavel().match).toBeNull()
    expect(gavel().notice).toContain('at least two facts')
  })

  it('seats the player against a rival from the venue rank with a fresh draft', () => {
    gavel().startMatch(1)
    const state = gavel()
    expect(state.screen).toBe('arena')
    expect(state.match?.phase).toBe('briefing')
    expect(state.venue.tier).toBe(1)
    expect(state.match?.turnSeconds).toBe(VENUE_BY_TIER[1].rules.turnSeconds)
    expect(rivalsForTier(1).some((p) => p.id === state.rival?.id)).toBe(true)
    expect(state.match?.away.name).toBe(state.rival?.name)
    // The draft may only offer tones the equipped styles actually grant.
    const granted = state.profile.loadout.styleIds.map((id) => styleById(id)?.tone)
    expect(granted).toContain(state.draft.tone)
    expect(state.draft.mode).toBe('builder')
    expect(state.settle).toBeNull()
  })

  it('will not let a mumble reach the bench', () => {
    takeTheFloor()
    useGavel.setState({
      draft: { ...gavel().draft, mode: 'free', freeText: 'um maybe' },
    })
    gavel().sendDraft()
    expect(gavel().match?.phase).toBe('speech')
    expect(gavel().notice).toContain('Say something the bench can weigh')

    gavel().say(null)
    useGavel.setState({ draft: { ...gavel().draft, freeText: CLEAN_SPEECH } })
    gavel().sendDraft()
    expect(gavel().match?.phase).toBe('reveal')
    expect(gavel().match?.pending?.text).toBe(CLEAN_SPEECH)
    expect(gavel().notice).toBeNull()
  })

  it('settles the profile once, when the winner is first known', () => {
    takeTheFloor()
    const before = gavel().profile
    gavel().forfeit()
    const first = gavel()
    expect(first.match?.winner).toBe('away')
    expect(first.settle).not.toBeNull()
    expect(first.profile.reputation).toBe(before.reputation + first.settle!.breakdown.reputation)
    expect(first.profile.clout).toBe(Math.max(0, before.clout + first.settle!.breakdown.clout))
    expect(first.profile.history[0].won).toBe(false)

    // A second finished action must not pay out again.
    gavel().forfeit()
    expect(gavel().profile.reputation).toBe(first.profile.reputation)
    expect(gavel().settle).toBe(first.settle)
    expect(gavel().profile.history).toHaveLength(1)
  })

  it('has no standing objections to spend in a rank-one room', () => {
    const tier1 = makeFixture(1, 'engine:gate')
    useGavel.setState({ venue: VENUE_BY_TIER[1], match: revealing(tier1.state, 'away') })
    gavel().raiseObjection('c-herring', 'red-herring')
    expect(gavel().match?.interrupt).toBeNull()

    const tier4 = makeFixture(4, 'engine:gate4')
    useGavel.setState({ venue: VENUE_BY_TIER[4], match: revealing(tier4.state, 'away') })
    expect(gavel().venue.rules.objections).toBe(true)
    gavel().raiseObjection('c-herring', 'red-herring')
    expect(gavel().match?.interrupt).toMatchObject({ by: 'home', against: 'away', valid: true })
  })

  it('walks out of the arena without stranding the match', () => {
    takeTheFloor()
    expect(gavel().screen).toBe('arena')
    gavel().leaveArena()
    expect(gavel().screen).toBe('venues')
    expect(gavel().match).toBeNull()
    expect(gavel().rival).toBeNull()
  })

  it('declines to study a card the archive cannot afford', () => {
    useGavel.setState({ profile: { ...gavel().profile, credits: 0 } })
    const before = gavel().profile
    gavel().unlock('f1-ledger')
    expect(gavel().profile.unlockedCards).toContain('f1-hallway')
    expect(gavel().profile.unlockedCards.includes('f1-ledger')).toBe(false)
    expect(gavel().profile).toBe(before)
    expect(gavel().notice).toContain('more credits')
  })
})

describe('the cast', () => {
  /**
   * Voices are the one place a copy-paste error is heard rather than seen: two rivals sharing an id makes
   * the same person answer from opposite ends of the room, and a null silently downgrades a speaker to
   * browser synthesis forever.
   */
  it('gives every speaker its own rendered voice', () => {
    expect(CAST.map((c) => c.id)).toEqual([...VOICE_IDS])
    const ids = CAST.map((c) => c.elevenId)
    expect(ids.every(Boolean), 'every cast entry needs an elevenId from `npm run voice -- --list-voices`').toBe(true)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('reads a seat back to the voice that speaks for it', () => {
    expect(voiceForSeat('dani')).toBe('dani')
    expect(voiceForSeat(null)).toBe('player')
    expect(voiceForSeat('nobody')).toBe('player')
    expect(BENCH_VOICE).toBe('bench')
  })
})

/** Puts a match into the state the arena reaches mid-delivery, with the given seat holding the floor. */
function revealing(state: MatchState, speaker: 'home' | 'away'): MatchState {
  const begun = matchReducer(state, { type: 'begin' })
  const handed = { ...begun, active: speaker, roundOpener: speaker === 'home' ? ('home' as const) : ('away' as const) }
  const submitted = matchReducer(handed, { type: 'submit', argument: argument({ seat: speaker, text: CLEAN_SPEECH }) })
  return matchReducer(submitted, { type: 'tick', dt: 2 })
}
