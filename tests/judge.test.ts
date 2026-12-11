import { describe, expect, it } from 'vitest'
import { scoreArgument, affinityFor, moodLabel } from '../src/game/judge/heuristic'
import { generateMotion } from '../src/game/content/topics'
import { VENUE_BY_TIER } from '../src/game/content/venues'
import { makeFixture, makeSpec, makeStats } from './fixtures'
import { clip } from '../src/game/match/compose'
import type { BuiltArgument, Competitor, TurnRecord } from '../src/game/types'
import type { JudgeRequest } from '../src/game/judge/types'

const venue = VENUE_BY_TIER[1]
const motion = generateMotion(1, 'judge:motion')

function speech(over: Partial<BuiltArgument> = {}): BuiltArgument {
  const text = 'The mechanism is simple: attendance ledgers show the cost falling year on year.'
  return {
    id: 'home-1',
    seat: 'home',
    intent: 'open',
    text,
    clips: [clip(text)],
    headline: 'Attendance ledgers show the cost falling',
    template: null,
    factIds: [],
    tone: 'measured',
    round: 1,
    ...over,
  }
}

function request(over: Partial<JudgeRequest> = {}): JudgeRequest {
  const { state } = makeFixture(1, 'judge:match')
  const author: Competitor = { ...state.home, loadout: makeSpec('home').loadout }
  return {
    motion,
    rules: venue.rules,
    author,
    rival: state.away,
    argument: speech(),
    rivalLast: null,
    round: 1,
    usedFacts: [],
    crowd: 0,
    mood: 'measured',
    timeUsed: 4,
    rngSeed: 'judge:seed',
    ...over,
  }
}

function turn(over: Partial<TurnRecord> = {}): TurnRecord {
  return {
    argument: speech({ seat: 'away', text: 'Their case rests on a single family and nothing else.' }),
    verdict: {
      scores: { alignment: 40, validity: 30, rebuttal: 20, delivery: 44 },
      evidence: 4,
      crowdSwing: -1,
      selfComposure: 0,
      rivalComposure: 0,
      fallacies: ['hasty-generalisation'],
      flags: ['fallacy'],
      comment: '',
      coaching: '',
    },
    round: 1,
    timeUsed: 5,
    ...over,
  }
}

describe('the local bench is reproducible', () => {
  it('returns byte-identical verdicts for the same request', () => {
    const first = scoreArgument(request())
    const second = scoreArgument(request())
    expect(first).toEqual(second)
  })

  it('labels the room mood for the HUD', () => {
    expect(moodLabel('empirical')).toContain('anecdote')
    expect(affinityFor('emotional', 'emotional')).toBeGreaterThan(affinityFor('emotional', 'aggressive'))
  })
})

describe('fact validity', () => {
  it('normalizes against the best card the speaker could have played, not an absolute scale', () => {
    const heavy = makeSpec('home', { factIds: ['f4-clause', 'f4-dossier', 'f3-trial'] })
    const author = { ...makeFixture(1, 'judge:ceiling').state.home, loadout: heavy.loadout }
    const best = scoreArgument(request({ author, argument: speech({ factIds: ['f4-clause'] }) }))
    const weak = scoreArgument(request({ author, argument: speech({ factIds: ['f1-hallway'] }) }))
    expect(best.scores.validity).toBeGreaterThan(weak.scores.validity)
    expect(best.scores.validity).toBeGreaterThan(50)
  })

  it('scores assertion above nothing but well below an equipped card', () => {
    const loadout = makeSpec('home', { factIds: ['f1-ledger', 'f1-clubvote', 'f1-receipts'] }).loadout
    const author = { ...makeFixture(1, 'judge:assert').state.home, loadout }
    // 42 content words clears the verbosity floor that turns assertion from 12 into 22.
    const long = scoreArgument(request({ author, argument: speech({ text: `${'The ledger shows the cost falling every year of the programme. '.repeat(6)}` }) }))
    const short = scoreArgument(request({ author }))
    const cited = scoreArgument(request({ author, argument: speech({ factIds: ['f1-ledger'] }) }))
    expect(cited.scores.validity).toBeGreaterThan(long.scores.validity)
    expect(long.scores.validity).toBeGreaterThan(short.scores.validity)
    expect(cited.scores.validity).toBeGreaterThan(60)
  })

  it('discounts a second card instead of doubling the file', () => {
    const loadout = makeSpec('home', { factIds: ['f1-ledger', 'f1-clubvote', 'f1-receipts'] }).loadout
    const author = { ...makeFixture(1, 'judge:pair').state.home, loadout }
    const one = scoreArgument(request({ author, argument: speech({ factIds: ['f1-ledger'] }) }))
    const two = scoreArgument(request({ author, argument: speech({ factIds: ['f1-ledger', 'f1-clubvote'] }) }))
    expect(two.scores.validity).toBeGreaterThan(one.scores.validity)
    expect(two.scores.validity).toBeLessThan(one.scores.validity * 2)
  })

  it('punishes a reused card, and Research Speed softens it', () => {
    const loadout = makeSpec('home', { factIds: ['f1-ledger', 'f1-clubvote'] }).loadout
    const thin = { ...makeFixture(1, 'judge:reuse').state.home, loadout }
    const fast = { ...thin, stats: { ...thin.stats, research: 11 } }
    const baseline = scoreArgument(request({ author: thin, argument: speech({ factIds: ['f1-ledger'] }) }))
    const reused = scoreArgument(request({ author: thin, usedFacts: ['f1-ledger'], argument: speech({ factIds: ['f1-ledger'] }) }))
    const reusedFast = scoreArgument(request({ author: fast, usedFacts: ['f1-ledger'], argument: speech({ factIds: ['f1-ledger'] }) }))
    expect(reused.scores.validity).toBeLessThan(baseline.scores.validity)
    expect(reused.flags).toContain('reused-fact')
    expect(reusedFast.scores.validity).toBeGreaterThan(reused.scores.validity)
  })

  it('refuses to weigh a card that is not in the briefcase', () => {
    const bare = scoreArgument(request({ argument: speech({ factIds: ['f4-clause'] }) }))
    expect(bare.flags).toContain('unequipped-fact')
    expect(bare.scores.validity).toBeLessThan(20)
  })

  it('catches a briefcase that argues with itself', () => {
    const loadout = makeSpec('home', { factIds: ['f3-recidivism', 'f4-deterrence'] }).loadout
    const author = { ...makeFixture(1, 'judge:conflict').state.home, loadout }
    const hit = scoreArgument(request({ author, argument: speech({ factIds: ['f3-recidivism', 'f4-deterrence'] }) }))
    expect(hit.flags).toContain('self-contradiction')
  })

  it('applies the venue evidence gate at the district court but not in the classroom', () => {
    const court = VENUE_BY_TIER[4]
    const loadout = makeSpec('home', { factIds: ['f1-hallway', 'f1-clubvote'] }).loadout
    const author = { ...makeFixture(4, 'judge:court').state.home, loadout }
    const anecdote = speech({ text: 'The hallway agrees with me that this works.', factIds: ['f1-hallway'] })
    const atHome = scoreArgument(request({ argument: anecdote }))
    const atCourt = scoreArgument(request({ rules: court.rules, author, argument: anecdote }))
    expect(atHome.flags).not.toContain('inadmissible')
    expect(atCourt.flags).toContain('inadmissible')
  })
})

describe('topic alignment', () => {
  it('rewards the motion vocabulary', () => {
    const onTopic = scoreArgument(request({
      argument: speech({ text: `${motion.keyTerms.join(', ')} — the mechanism is the whole case here and the ledger proves it.` }),
    }))
    const offTopic = scoreArgument(request({
      argument: speech({ text: 'The basketball league had a wonderful season last year and the crowd loved it.' }),
    }))
    expect(onTopic.scores.alignment).toBeGreaterThan(offTopic.scores.alignment)
    expect(offTopic.flags).toContain('off-topic')
  })

  it('takes a heavy penalty on evidence when the room is told the motion by name', () => {
    const offTopic = scoreArgument(request({
      argument: speech({ text: 'Basketball season was great, the crowd loved it, my own street agrees.' }),
    }))
    const onTopic = scoreArgument(request({
      argument: speech({ text: `${motion.keyTerms[0]} and ${motion.keyTerms[1]}: the ledger shows cost falling year on year.` }),
    }))
    expect(offTopic.evidence).toBeLessThanOrEqual(Math.max(1, Math.round(onTopic.evidence * 0.3)))
  })

  it('lets an equipped fact carry alignment when the prose is thin', () => {
    const loadout = makeSpec('home', { factIds: ['f2-ward'] }).loadout
    const author = { ...makeFixture(1, 'judge:factalign').state.home, loadout }
    // Three of the Ward Census's own register words, and none of the motion's.
    const thin = scoreArgument(request({ author, argument: speech({ text: 'The policy office counted households, and the register is public.', factIds: ['f2-ward'] }) }))
    const nothing = scoreArgument(request({ author, argument: speech({ text: 'It is obvious, everyone can see it.' }) }))
    expect(thin.scores.alignment).toBeGreaterThan(nothing.scores.alignment)
    expect(thin.scores.alignment).toBeGreaterThan(0)
  })
})

describe('rebuttal', () => {
  it('opens at a flat baseline when there is nothing to answer', () => {
    const open = scoreArgument(request())
    expect(open.scores.rebuttal).toBe(30)
    expect(open.notes?.join(' ')).toContain('nothing to rebut')
  })

  it('pays for quoting and negating the other side', () => {
    const rivalLast = turn()
    const answering = scoreArgument(request({
      rivalLast,
      argument: speech({
        intent: 'rebut',
        text: 'They said one case is enough. It is not: the ledger covers 6,400 people, and the pattern they describe does not hold.',
      }),
    }))
    const ignoring = scoreArgument(request({
      rivalLast,
      argument: speech({ intent: 'rebut', text: 'The programme is good and the numbers are on our side of the argument.' }),
    }))
    expect(answering.scores.rebuttal).toBeGreaterThan(ignoring.scores.rebuttal)
    expect(ignoring.scores.rebuttal).toBeLessThan(30)
  })

  it('only pays the counter bonus when the card is equipped and matches', () => {
    const rivalLast = turn()
    const loadout = makeSpec('home', { counterIds: ['c-generalise'] }).loadout
    const author = { ...makeFixture(1, 'judge:counter').state.home, loadout }
    const withCounter = scoreArgument(request({ author, rivalLast, argument: speech({ intent: 'counter' }) }))
    const without = scoreArgument(request({ rivalLast, argument: speech({ intent: 'counter' }) }))
    expect(withCounter.flags).toContain('countered')
    expect(withCounter.scores.rebuttal).toBeGreaterThan(without.scores.rebuttal)
    expect(withCounter.rivalComposure).toBeGreaterThan(without.rivalComposure)
    expect(without.flags).not.toContain('countered')
  })

  it('credits a strong turn on the board', () => {
    const loadout = makeSpec('home', { counterIds: ['c-generalise'] }).loadout
    const author = { ...makeFixture(1, 'judge:strong').state.home, loadout }
    const hit = scoreArgument(request({
      author,
      rivalLast: turn(),
      argument: speech({
        intent: 'counter',
        text: 'They said one case is enough. It is not: their case is not evidence, and the base rate answers it, and the cohort data is not on their side.',
      }),
    }))
    expect(hit.flags).toContain('strong-rebuttal')
  })
})

describe('delivery and the room', () => {
  it('rewards the register the room is currently in', () => {
    const text = 'One family waited eleven months. That is the argument, and it is not a statistic.'
    const warm = scoreArgument(request({ mood: 'emotional', argument: speech({ text, tone: 'emotional' }) }))
    const cold = scoreArgument(request({ mood: 'measured', argument: speech({ text, tone: 'emotional' }) }))
    expect(warm.scores.delivery).toBeGreaterThan(cold.scores.delivery)
    expect(warm.crowdSwing).toBeGreaterThan(cold.crowdSwing)
  })

  it('penalises filler and going the distance on the clock', () => {
    const padded = scoreArgument(request({
      argument: speech({ text: 'Frankly, as we all know, everyone knows this is kind of obvious and sort of settled.' }),
    }))
    expect(padded.flags).toContain('stalling')
    const overran = scoreArgument(request({ timeUsed: venue.rules.turnSeconds, argument: speech() }))
    expect(overran.flags).toContain('stalling')
  })

  it('cuts delivery when a fallacy lands on the record', () => {
    const clean = scoreArgument(request({ argument: speech({ text: 'The audit covers 6,400 matched cases and the effect holds.' }) }))
    const dirty = scoreArgument(request({ argument: speech({ text: 'The audit is right because the audit says so, and my opponent is ignorant besides.' }) }))
    expect(dirty.fallacies.length).toBeGreaterThan(0)
    expect(dirty.scores.delivery).toBeLessThan(clean.scores.delivery)
    expect(dirty.selfComposure).toBeLessThan(0)
  })

  it('reads an equipped style signature into the notes', () => {
    const loadout = makeSpec('home', { styleIds: ['s-measured'] }).loadout
    const author = { ...makeFixture(1, 'judge:style').state.home, loadout }
    const res = scoreArgument(request({ author, argument: speech({ tone: 'measured' }) }))
    expect(res.notes?.join(' ')).toContain('Measured Cadence')
  })
})

describe('what the turn does to the match', () => {
  it('arms extra evidence on a closing statement', () => {
    const base = speech({ text: 'The mechanism is simple: the attendance ledger shows the cost falling year on year and the audit agrees.' })
    const open = scoreArgument(request({ argument: base }))
    const closing = scoreArgument(request({ argument: { ...base, intent: 'closing' } }))
    expect(closing.evidence).toBeGreaterThan(open.evidence)
  })

  it('makes a polished speaker cost the other side nerve', () => {
    const wallflower = { ...makeFixture(1, 'judge:nerve').state.home, stats: makeStats({ logic: 1 }) }
    const showman = { ...wallflower, stats: { ...wallflower.stats, charisma: 12 } }
    const quiet = scoreArgument(request({ author: wallflower }))
    const loud = scoreArgument(request({ author: showman }))
    expect(loud.rivalComposure).toBeGreaterThan(quiet.rivalComposure)
    expect(loud.scores.delivery).toBeGreaterThan(quiet.scores.delivery)
  })

  it('multiplies entered evidence by Logic, which is what the stat is for', () => {
    const state = makeFixture(1, 'judge:logic').state
    const dim = { ...state.home, stats: makeStats({ logic: 1 }) }
    const sharp = { ...state.home, stats: makeStats({ logic: 12 }) }
    expect(scoreArgument(request({ author: sharp })).evidence).toBeGreaterThan(scoreArgument(request({ author: dim })).evidence)
  })

  it('never enters negative evidence, whatever the reading', () => {
    const offTopic = scoreArgument(request({
      argument: speech({ text: 'Basketball. Also my opponent is ignorant and everyone already knows.' }),
    }))
    expect(offTopic.evidence).toBeGreaterThanOrEqual(0)
    expect(offTopic.flags).toContain('off-topic')
  })
})
