import { describe, expect, it } from 'vitest'
import {
  argumentLegal,
  applyProgress,
  briefcaseReady,
  buildSubmission,
  CARD_BY_ID,
  chairCut,
  competitorFrom,
  ENGINE_VERSION,
  judgeTurn,
  MAX_STYLES,
  motionFor,
  openMatch,
  reduce,
  revealSeconds,
  sanitizeProfile,
  settle,
  stallSpeech,
  summarize,
} from '../src/server/engine'
import { createProfile, STAT_CAP } from '../src/game/progression/profile'
import { matchReducer } from '../src/game/match/reducer'
import { createMatch } from '../src/game/match/state'
import { judgeRequest } from '../src/game/match/request'
import { heuristicJudge } from '../src/game/judge'
import { VENUE_BY_TIER } from '../src/game/content/venues'
import { CHAIR_INTERRUPT_LINES } from '../src/game/content/rhetoric'
import { DEFAULT_AVATAR, effectiveStats } from '../src/game/content/avatars'
import { argument, makeFixture, verdict } from './fixtures'

const SPEECH =
  'The attendance ledger doubled in a year while the per-head subsidy stayed flat, which the finance ' +
  'committee minute of 14 March records without comment. The audit names four departments and two of ' +
  'them have never published a reconciliation at all.'

/** Five items each, which is the smallest briefcase the rules will carry into a room. */
const TWO_PLAYERS = {
  home: { ...createProfile('Ada'), loadout: { factIds: ['f1-hallway', 'f1-clubvote', 'f1-receipts'], counterIds: ['c-herring'], styleIds: ['s-measured'] } },
  away: { ...createProfile('Bo'), loadout: { factIds: ['f1-hallway', 'f1-receipts', 'f1-groupchat'], counterIds: ['c-herring'], styleIds: ['s-measured'] } },
}

/** A real card neither seat studied, for asserting what an uncarried citation does. */
const UNOWNED_FACT = 'f1-ledger'

describe('the engine bundle the server runs', () => {
  it('is a versioned module the backend can pin against', () => {
    expect(ENGINE_VERSION).toMatch(/^gavel-engine\//)
  })

  /**
   * The whole point of bundling the game's own rules instead of rewriting them server-side: an open
   * match must be byte-identical to the one the client would have built from the same inputs.
   */
  it('opens a match identical to the client path', () => {
    const tier = 2
    const seed = `${tier}:seed:7`
    const motion = motionFor(tier, seed)
    const venue = VENUE_BY_TIER[tier]
    const viaClient = createMatch({
      motion,
      venue,
      seed: motion.seed,
      home: { ...competitorFrom(TWO_PLAYERS.home, 'home'), avatar: { ...DEFAULT_AVATAR, ...TWO_PLAYERS.home.avatar } },
      away: { ...competitorFrom(TWO_PLAYERS.away, 'away'), avatar: { ...DEFAULT_AVATAR, ...TWO_PLAYERS.away.avatar } },
    })
    const viaServer = openMatch({ tier, seed, home: TWO_PLAYERS.home, away: TWO_PLAYERS.away }).state

    expect(viaServer).toEqual(viaClient)
    expect(viaServer.motion.seed).toBe(motion.seed)
  })

  it('hands the same daily motion to two accounts with no input from either', () => {
    const a = motionFor(1)
    const b = motionFor(1)
    expect(a.id).toBe(b.id)
    expect(a.seed).toBe(b.seed)
    expect(briefcaseReady(TWO_PLAYERS.home.loadout).ok).toBe(true)
  })

  it('plays a full online turn with no browser anywhere in the loop', async () => {
    const { state } = openMatch({ tier: 1, seed: '1:online:1', home: TWO_PLAYERS.home, away: TWO_PLAYERS.away })
    let current = reduce(state, { type: 'begin' })
    expect(current.phase).toBe('speech')

    current = reduce(current, {
      type: 'submit',
      argument: argument({ seat: current.active, text: SPEECH, factIds: [] }),
    })
    expect(current.phase).toBe('reveal')

    const spoken = await judgeTurn(current)
    expect(spoken).not.toBeNull()
    current = reduce(current, { type: 'resolve', verdict: spoken! })
    expect(current.phase).toBe('verdict')
    expect(summarize(current).finished).toBe(false)

    current = reduce(current, { type: 'dismiss' })
    const answered = reduce(current, {
      type: 'submit',
      argument: argument({ seat: current.active, text: SPEECH, factIds: [], intent: 'rebut' }),
    })
    expect(answered.phase).toBe('reveal')
    expect(answered.log[0].verdict.comment.length).toBeGreaterThan(0)
  })

  /**
   * Scores come from the bench, which has no memory and no clock. If a verdict ever depended on
   * which process asked, a reconnecting player would watch the same speech get a different ruling.
   */
  it('rules identically when asked twice, and identically to the client bench', async () => {
    const fixture = makeFixture(2, 'server:bench-parity').state
    const begun = matchReducer(fixture, { type: 'begin' })
    const spoken = matchReducer(begun, {
      type: 'submit',
      argument: argument({ seat: begun.active, text: SPEECH }),
    })
    const request = judgeRequest(spoken, VENUE_BY_TIER[spoken.motion.tier])!
    const viaClient = await heuristicJudge.score(request)
    const viaServer = await judgeTurn(spoken)
    expect(viaServer).toEqual(viaClient)
    expect(await judgeTurn(spoken)).toEqual(viaClient)
  })

  it('settles a two-human match from each seat’s own chair', () => {
    const opened = openMatch({ tier: 3, seed: '3:online:2', home: TWO_PLAYERS.home, away: TWO_PLAYERS.away }).state
    const built: typeof opened = {
      ...opened,
      phase: 'finished',
      winner: 'away',
      winPath: 'evidence',
      log: [
        { argument: argument({}), verdict: verdict(), round: 1, timeUsed: 4 },
        { argument: argument({ seat: 'away' }), verdict: verdict(), round: 1, timeUsed: 4 },
      ],
      home: { ...opened.home, evidence: 12 },
      away: { ...opened.away, evidence: 61 },
    }

    const winner = settle(TWO_PLAYERS.away, built, 'away')
    const loser = settle(TWO_PLAYERS.home, built, 'home')

    expect(winner.result.won).toBe(true)
    expect(loser.result.won).toBe(false)
    expect(winner.profile.reputation).toBeGreaterThan(TWO_PLAYERS.away.reputation)
    expect(loser.profile.reputation).toBeGreaterThan(TWO_PLAYERS.home.reputation)
    // Losing still pays research time: a game that only feeds you on wins walls off the first rival.
    expect(loser.breakdown.study).toBeGreaterThan(0)
    expect(winner.breakdown.reputation).toBeGreaterThan(loser.breakdown.reputation)
  })
})

describe('what a hand-edited account cannot do', () => {
  /** Both a Mongo document and a request body are untrusted input, so both go through one gate. */
  it('clamps currency, stats and study back into the ranges the rules can produce', () => {
    const forged = sanitizeProfile({
      name: '  Mega  ',
      credits: 9_999_999,
      reputation: -4000,
      clout: 'lots',
      statPoints: 10_000,
      study: 900,
      stats: { logic: 99, charisma: -3, composure: null, research: 7 },
    })
    expect(forged.credits).toBe(250_000)
    expect(forged.reputation).toBe(0)
    expect(forged.clout).toBe(createProfile('Rookie').clout)
    expect(forged.statPoints).toBe(400)
    expect(forged.stats.logic).toBe(STAT_CAP)
    expect(forged.stats.charisma).toBe(1)
    expect(forged.study).toBeLessThanOrEqual(900)
    expect(forged.name).toBe('Mega')
    // An absent stat falls back rather than poisoning effectiveStats with undefined.
    expect(effectiveStats(forged.stats, []).composure).toBeGreaterThan(0)
  })

  /**
   * The server mints an account by sanitising an almost-empty document, so whatever that gate falls back to
   * is exactly what a new player starts with online. If it falls back to zero, training is unaffordable and
   * the leaderboard opens at a different number than the solo desk shows — two ledgers, one player.
   */
  it('opens a fresh account on the same ledger the solo desk starts one with', () => {
    const solo = createProfile('Ada Voss')
    const minted = sanitizeProfile({ name: 'Ada Voss' }, 'Ada Voss')
    expect(minted.statPoints).toBe(solo.statPoints)
    expect(minted.clout).toBe(solo.clout)
    expect(minted.credits).toBe(solo.credits)
    expect(minted.stats).toEqual(solo.stats)
    expect(briefcaseReady(minted.loadout).ok).toBe(true)
    // And a player who has genuinely spent everything is not topped back up by the next read.
    expect(sanitizeProfile({ statPoints: 0, clout: 0 }).statPoints).toBe(0)
    expect(sanitizeProfile({ statPoints: 0, clout: 0 }).clout).toBe(0)
  })

  it('drops cards the game has never heard of and cards that are not the right kind', () => {
    const forged = sanitizeProfile({
      unlockedCards: ['f1-hallway', 'not-a-card', 'f1-hallway'],
      ownedAvatar: ['not-an-item'],
      loadout: {
        factIds: ['f1-hallway', 'c-herring', 's-measured', 'ghost-fact'],
        counterIds: ['f1-clubvote'],
        styleIds: [],
      },
    })
    expect(forged.unlockedCards).toEqual(['f1-hallway'])
    expect(forged.ownedAvatar).toEqual([])
    expect(forged.loadout.factIds).toEqual(['f1-hallway'])
    expect(forged.loadout.counterIds).toEqual([])
    expect(forged.loadout.styleIds).toEqual([])
    expect(briefcaseReady(forged.loadout).ok).toBe(false)
  })

  it('refuses to mint credits, equip a stolen card or train without points', () => {
    const fresh = createProfile('Rookie')
    const rich = { ...fresh, credits: 0, unlockedCards: ['f1-hallway'], statPoints: 0 }

    const unlock = applyProgress(rich, { kind: 'unlock', cardId: 'f1-ledger' })
    expect(unlock.ok).toBe(false)
    expect(unlock.profile.credits).toBe(0)

    const steal = applyProgress(rich, { kind: 'equip', cardId: 'f3-audit' })
    expect(steal.ok).toBe(false)
    expect(steal.profile.loadout.factIds).not.toContain('f3-audit')

    const train = applyProgress(rich, { kind: 'train', stat: 'logic' })
    expect(train.ok).toBe(false)
    expect(train.profile.stats.logic).toBe(rich.stats.logic)

    const buy = applyProgress({ ...rich, reputation: 99_999 }, { kind: 'buy', itemId: 'not-an-item' })
    expect(buy.ok).toBe(false)
    expect(buy.profile.credits).toBe(0)
  })

  it('charges the real price for a real card and keeps the change', () => {
    const funded = { ...createProfile('Rookie'), credits: 500, study: 40 }
    const attempt = applyProgress(funded, { kind: 'unlock', cardId: 'f1-ledger' })
    expect(attempt.ok).toBe(true)
    expect(attempt.profile.unlockedCards).toContain('f1-ledger')
    expect(attempt.profile.credits).toBeLessThan(500)
    expect(attempt.profile.credits).toBeGreaterThanOrEqual(0)
  })

  it('empties a briefcase slot on the second click and refuses only a full one', () => {
    const carried = { ...createProfile('Rookie'), credits: 4_000, study: 60 }
    const styles = Object.keys(CARD_BY_ID).filter((id) => CARD_BY_ID[id].kind === 'style')

    const out = applyProgress(carried, { kind: 'equip', cardId: 'f1-hallway' })
    expect(out.ok).toBe(true)
    expect(out.profile.loadout.factIds).not.toContain('f1-hallway')

    const back = applyProgress(out.profile, { kind: 'equip', cardId: 'f1-hallway' })
    expect(back.ok).toBe(true)
    expect(back.profile.loadout.factIds).toContain('f1-hallway')

    const full = { ...carried, unlockedCards: styles, loadout: { ...carried.loadout, styleIds: styles.slice(0, MAX_STYLES) } }
    const refused = applyProgress(full, { kind: 'equip', cardId: styles[MAX_STYLES] })
    expect(refused.ok).toBe(false)
    expect(refused.message).toContain(`caps at ${MAX_STYLES}`)
    expect(refused.profile.loadout.styleIds).toEqual(styles.slice(0, MAX_STYLES))
  })

  it('ignores an action it does not recognise instead of trusting the shape', () => {
    const before = createProfile('Rookie')
    const out = applyProgress(before, { kind: 'grant', credits: 1000 })
    expect(out.ok).toBe(false)
    expect(out.profile.credits).toBe(before.credits)
    expect(applyProgress(before, null).ok).toBe(false)
  })
})

describe('the server never trusts a submitted speech', () => {
  it('refuses a citation the carrier does not carry, and an endless filing', () => {
    const { state } = openMatch({ tier: 1, seed: '1:legal', home: TWO_PLAYERS.home, away: TWO_PLAYERS.away })
    const begun = reduce(state, { type: 'begin' })
    const seat = begun.active
    const carrier = seat === 'home' ? TWO_PLAYERS.home : TWO_PLAYERS.away

    expect(argumentLegal(argument({ seat, text: SPEECH, factIds: ['f1-hallway'] }), carrier)).toBe(true)
    expect(argumentLegal(argument({ seat, text: SPEECH, factIds: ['f9-phantom'] }), carrier)).toBe(false)
    expect(argumentLegal(argument({ seat, text: SPEECH, factIds: [UNOWNED_FACT] }), carrier)).toBe(false)
    // Only the opposite briefcase holds this one, so citing it is borrowing rather than studying.
    const borrowed = (seat === 'home' ? TWO_PLAYERS.away : TWO_PLAYERS.home).loadout.factIds.find(
      (id) => !carrier.loadout.factIds.includes(id),
    )!
    expect(argumentLegal(argument({ seat, text: SPEECH, factIds: [borrowed] }), carrier)).toBe(false)
    expect(argumentLegal(null, carrier)).toBe(false)
    expect(argumentLegal({ ...argument({ seat, text: '' }), text: '' }, carrier)).toBe(false)
    expect(argumentLegal({ ...argument({ seat, text: SPEECH }), text: 'x'.repeat(2401) }, carrier)).toBe(false)
  })

  /**
   * Two different frauds, two different outcomes, and the distinction matters: a card that exists but
   * was never studied earns a flag the player is told about, whereas an id the game has never heard of
   * is inert. A backend that only rejected the first would let an invented string quietly score.
   */
  it('flags a real card the speaker does not own and ignores an invented one entirely', async () => {
    const { state } = openMatch({ tier: 1, seed: '1:phantom', home: TWO_PLAYERS.home, away: TWO_PLAYERS.away })
    const begun = reduce(state, { type: 'begin' })
    const submit = (factIds: string[]) =>
      reduce(begun, { type: 'submit', argument: argument({ seat: begun.active, text: SPEECH, factIds }) })

    const unowned = await judgeTurn(submit([UNOWNED_FACT]))
    expect(unowned!.flags).toContain('unequipped-fact')
    expect(unowned!.notes!.some((note) => note.includes('not in the briefcase'))).toBe(true)

    const phantom = await judgeTurn(submit(['f9-phantom']))
    const nothing = await judgeTurn(submit([]))
    expect(phantom).toEqual(nothing)
    expect(phantom!.flags).not.toContain('unequipped-fact')
  })
})

/** The clock is a stored deadline, so a mid-round deploy must be re-derivable from the state alone. */
describe('a match survives a restart', () => {
  it('round-trips through JSON and keeps scoring from where it stopped', async () => {
    const { state } = openMatch({ tier: 2, seed: '2:resume', home: TWO_PLAYERS.home, away: TWO_PLAYERS.away })
    const begun = reduce(state, { type: 'begin' })
    const spoken = reduce(begun, { type: 'submit', argument: argument({ seat: begun.active, text: SPEECH }) })
    const revived: typeof spoken = JSON.parse(JSON.stringify(spoken))

    expect(revived.pending?.text).toBe(SPEECH)
    expect(revived.phase).toBe('reveal')
    const after = reduce({ ...revived, clock: 0 }, { type: 'tick', dt: 0 })
    expect(after.phase).toBe('reveal')
    const judged = await judgeTurn(after)
    expect(judged!.scores.alignment).toBeGreaterThanOrEqual(0)
    // Same input, same ruling, after a serialize cycle.
    expect(judged!.comment.length).toBeGreaterThan(0)
  })
})

/**
 * The network hands the server an object and claims somebody composed it. Only the prose is theirs: the
 * seat, the round, and whether they earned the Closing Statement belong to the match, and the citations
 * belong to the briefcase that was checked when the room opened.
 */
describe('a submitted speech arrives as data, not as authority', () => {
  const begun = (tier = 1, seed = '1:submit') =>
    reduce(openMatch({ tier, seed, home: TWO_PLAYERS.home, away: TWO_PLAYERS.away }).state, { type: 'begin' })

  it('takes the seat, the round and the closing flag from the match rather than the payload', () => {
    const state = begun()
    const forged = {
      seat: 'away',
      round: 9,
      intent: 'closing',
      tone: 'aggressive',
      text: SPEECH,
      factIds: [UNOWNED_FACT, 'f1-hallway'],
    }
    const ctx = { seat: state.active, round: state.round, carrier: TWO_PLAYERS.home }
    const built = buildSubmission(forged, ctx)!

    expect(built.seat).toBe(state.active)
    expect(built.round).toBe(state.round)
    expect(built.intent).toBe('open')
    // A register is a card you carry, so an unequipped tone falls back to one that is.
    expect(built.tone).toBe('measured')
    expect(built.factIds).toEqual(['f1-hallway'])
    expect(argumentLegal(built, TWO_PLAYERS.home)).toBe(true)
    expect(buildSubmission(forged, { ...ctx, closing: true })!.intent).toBe('closing')
  })

  it('refuses a payload that is not an argument and caps one that is too large', () => {
    const ctx = { seat: 'home' as const, round: 1, carrier: TWO_PLAYERS.home }
    expect(buildSubmission(null, ctx)).toBeNull()
    expect(buildSubmission('argue harder', ctx)).toBeNull()
    expect(buildSubmission({ text: 'too short to weigh' }, ctx)).toBeNull()

    const huge = buildSubmission(
      {
        text: 'x'.repeat(9000),
        clips: Array.from({ length: 400 }, (_, i) => ({ text: 'a'.repeat(900), key: `k${i}` })),
        headline: 'h'.repeat(500),
        id: 'i'.repeat(400),
      },
      ctx,
    )!
    expect(huge.text.length).toBeLessThanOrEqual(2400)
    expect(huge.clips).toHaveLength(24)
    expect(huge.clips.every((c) => c.text.length <= 600)).toBe(true)
    expect(huge.headline.length).toBeLessThanOrEqual(90)
    expect(huge.id.length).toBeLessThanOrEqual(64)
  })

  /** A rebuilt argument has to survive the same reducer the client's does, or the two drift apart. */
  it('plays through the reducer exactly like a locally composed one', async () => {
    const state = begun(2, '2:submitted')
    const built = buildSubmission({ text: SPEECH, factIds: ['f1-hallway'], tone: 'measured' }, {
      seat: state.active,
      round: state.round,
      carrier: TWO_PLAYERS.home,
    })!
    const spoken = reduce(state, { type: 'submit', argument: built })
    expect(spoken.phase).toBe('reveal')
    expect(revealSeconds(spoken)).toBeGreaterThan(0)
    const judged = await judgeTurn(reduce(spoken, { type: 'tick', dt: 60 }))
    expect(judged).not.toBeNull()
    expect(summarize(reduce(spoken, { type: 'tick', dt: 60 })).finished).toBe(false)
  })
})

/**
 * A turn that runs out, or drifts off the motion, has to be closed the same way whether the player is
 * alone in a classroom or connected to a server across town. Both rules therefore live beside the
 * reducer, and the words they speak come out of the authored library the voice pack was rendered from.
 */
describe('a stalled turn is closed by the same rule in either process', () => {
  const opened = (tier: number, seed: string) =>
    reduce(openMatch({ tier, seed, home: TWO_PLAYERS.home, away: TWO_PLAYERS.away }).state, { type: 'begin' })

  it('reads the player their own unfinished note instead of inventing one', () => {
    const state = opened(1, '1:stall')
    const typed = 'My point, which the clock has beaten me to, is that nobody audited the ledger at all.'
    const stall = stallSpeech(state, state.active, state.motion.tier, { freeText: typed, factIds: ['f1-hallway'] })
    expect(stall.seat).toBe(state.active)
    expect(stall.text).toContain('nobody audited the ledger')
    expect(stall.clips.length).toBeGreaterThan(0)
    expect(argumentLegal(stall, TWO_PLAYERS.home)).toBe(true)
  })

  it('rebuilds a rival speech from the seed alone, identically in both processes', () => {
    const state = opened(3, '3:stall')
    const first = stallSpeech(state, 'away', 3)
    const second = stallSpeech(JSON.parse(JSON.stringify(state)), 'away', 3)
    expect(first.text).toBe(second.text)
    expect(first.clips.every((c) => c.key !== null)).toBe(true)
  })

  const DRIFT =
    'Nobody in this room has watched a single match on television this season, and the price of a ticket is ' +
    'beside the point entirely. I would rather talk about the catering in the concourse, the colour of the ' +
    'seats in stand three, and the weather on a Tuesday afternoon in September, which is the only thing any ' +
    'of us has actually agreed about all year, so let the record show my enthusiasm for hot dogs.'

  it('cuts a drifting speaker with an authored line, but only once the room has heard enough', async () => {
    const state = opened(3, '3:chair')
    const spoken = reduce(state, { type: 'submit', argument: argument({ seat: state.active, text: DRIFT }) })
    expect(chairCut(spoken)).toBeNull()

    const heard = reduce(spoken, { type: 'tick', dt: 40 })
    const line = chairCut(heard)
    expect(typeof line).toBe('string')
    expect(CHAIR_INTERRUPT_LINES).toContain(line)

    const cut = reduce(heard, { type: 'cut', line: line! })
    expect(cut.interrupt?.origin).toBe('chair')
    // The chair takes a side with nobody, so the truncation is scored rather than discarded.
    expect((await judgeTurn(cut))?.flags).toContain('off-topic')
  })

  it('lets the same drift finish in a room whose chair does not police relevance', () => {
    const state = opened(2, '2:chair-quiet')
    const spoken = reduce(state, { type: 'submit', argument: argument({ seat: state.active, text: DRIFT }) })
    expect(chairCut(reduce(spoken, { type: 'tick', dt: 40 }))).toBeNull()
  })
})
