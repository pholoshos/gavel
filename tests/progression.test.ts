import { describe, expect, it, vi } from 'vitest'
import {
  EQUIP_LIMITS, STAT_CAP, STUDY_REGEN_MS, canUnlock, cardUnlockCost, createProfile, equipCap,
  matchesWon, settleMatch, spendStatPoint, studyCap, studyTimeFor, tickStudyTime, titleFor,
  toggleEquip, unlockCard, type Profile,
} from '../src/game/progression/profile'
import { generateMotion } from '../src/game/content/topics'
import { CARD_BY_ID, STARTER_FACTS } from '../src/game/content/cards'
import { highestUnlocked } from '../src/game/content/venues'
import { argument, makeFixture, verdict } from './fixtures'
import type { MatchResult, MatchState, SeatId, TurnRecord, WinPath } from '../src/game/types'

// profile persistence is guarded but reads localStorage, and the store module touches it at boot.
vi.stubGlobal('localStorage', {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
})

const HOUR = 3_600_000

/** A profile with enough money to isolate the rank gate from the price gate. */
function wealthy(over: Partial<Profile> = {}): Profile {
  return { ...createProfile('Test'), credits: 100_000, study: 400, studyAt: Date.now() - HOUR, ...over }
}

function spoken(count: number, ev: number): TurnRecord[] {  return Array.from({ length: count }, (_, i) => ({
    argument: argument({ id: `p${i}`, seat: (i % 2 === 0 ? 'home' : 'away') as SeatId }),
    verdict: verdict({ evidence: ev }),
    round: Math.floor(i / 2) + 1,
    timeUsed: 12,
  }))
}

function record(won: boolean): MatchResult {
  return { motionId: 'prog:motion', won, path: 'evidence', rounds: 3, reputation: 60, clout: 8, credits: 40, at: new Date().toISOString() }
}

function finished(winner: SeatId | null, path: WinPath, over: Partial<MatchState> = {}): MatchState {
  const { state } = makeFixture(1, 'prog:settle')
  return {
    ...state,
    phase: 'finished',
    winner,
    winPath: path,
    log: spoken(6, 5),
    crowd: 20,
    home: { ...state.home, evidence: 30 },
    away: { ...state.away, evidence: 10 },
    ...over,
  }
}

describe('Study Time', () => {
  it('accrues one point per interval and stops at the cap', () => {
    const base = createProfile()
    const later = { ...base, studyAt: base.studyAt - 3 * STUDY_REGEN_MS }
    expect(studyTimeFor(later, later.studyAt + 3 * STUDY_REGEN_MS)).toBe(base.study + 3)
    const overflowing = { ...base, studyAt: base.studyAt - 500 * STUDY_REGEN_MS }
    expect(studyTimeFor(overflowing, overflowing.studyAt)).toBeLessThanOrEqual(studyCap(base.stats.research))
  })

  it('Research Speed buys both a higher ceiling and a faster refill', () => {
    const patient = { ...createProfile(), study: 0, studyAt: Date.now() - 10 * STUDY_REGEN_MS }
    const quick = { ...patient, stats: { ...patient.stats, research: 10 } }
    expect(studyCap(10)).toBeGreaterThan(studyCap(3))
    expect(studyTimeFor(quick)).toBeGreaterThan(studyTimeFor(patient))
  })

  it('rolls the accrual into the clock so a reload cannot mint the same time twice', () => {
    const base = { ...createProfile(), studyAt: Date.now() - 4 * STUDY_REGEN_MS }
    const ticked = tickStudyTime(base)
    expect(ticked.study).toBeGreaterThan(base.study)
    expect(tickStudyTime(ticked).study).toBe(ticked.study)
    // At the cap the timestamp still moves, so the profile does not look permanently stale.
    const maxed = { ...ticked, study: studyCap(ticked.stats.research), studyAt: ticked.studyAt - STUDY_REGEN_MS }
    expect(tickStudyTime(maxed).studyAt).toBeGreaterThan(maxed.studyAt)
  })
})

describe('the archive', () => {
  it('locks cards behind the rank the record has opened', () => {
    const rookie = wealthy()
    expect(highestUnlocked(rookie.reputation).tier).toBe(1)
    expect(canUnlock(rookie, 'f2-ward').reason).toMatch(/Requires Rank 2/)
    expect(canUnlock(rookie, 'f4-clause').ok).toBe(false)
    const advocate = wealthy({ reputation: highestUnlocked(0).unlockRep + 4000 })
    expect(canUnlock(advocate, 'f4-clause').ok).toBe(true)
  })

  it('says which price is short rather than refusing silently', () => {
    const card = CARD_BY_ID['f1-ledger']
    const poor = { ...wealthy(), credits: 0 }
    expect(canUnlock(poor, 'f1-ledger').reason).toMatch(/more credits/)
    const brokeOfTime = { ...wealthy(), study: 0, studyAt: Date.now() }
    expect(canUnlock(brokeOfTime, 'f1-ledger').reason).toMatch(/more Study Time/)
    const ready = wealthy()
    expect(card.tier).toBe(1)
    expect(canUnlock(ready, 'f1-ledger').ok).toBe(true)
  })

  it('charges once and never again', () => {
    const before = wealthy()
    const cost = cardUnlockCost(before, 'f1-ledger')
    const attempt = unlockCard(before, 'f1-ledger')
    expect(attempt.ok).toBe(true)
    const after = attempt.profile!
    expect(after.credits).toBe(before.credits - cost.credits)
    expect(after.study).toBe(studyTimeFor(before) - cost.study)
    expect(after.unlockedCards).toContain('f1-ledger')
    expect(canUnlock(after, 'f1-ledger').reason).toMatch(/Already in the archive/)
    expect(unlockCard(after, 'f1-ledger').profile).toBeUndefined()
  })

  it('Research Speed discounts the study price of a card', () => {
    const slow = wealthy()
    const fast = { ...slow, stats: { ...slow.stats, research: 12 } }
    expect(cardUnlockCost(fast, 'f3-cohort').study).toBeLessThan(cardUnlockCost(slow, 'f3-cohort').study)
    // A counter is harder to master than a fact of the same price.
    expect(cardUnlockCost(slow, 'c-strawman').credits).toBeGreaterThan(CARD_BY_ID['c-strawman'].cost)
  })

  it('will not carry a card that was never studied', () => {
    const p = wealthy()
    expect(p.unlockedCards).not.toContain('f2-ward')
    const untouched = toggleEquip(p, 'f2-ward')
    expect(untouched.loadout.factIds).toBe(p.loadout.factIds)
  })
})

describe('the briefcase', () => {
  it('caps each bucket separately', () => {
    expect(equipCap('fact')).toBe(EQUIP_LIMITS.facts)
    expect(equipCap('counter')).toBe(EQUIP_LIMITS.counters)
    expect(equipCap('style')).toBe(EQUIP_LIMITS.styles)
    const facts = ['f1-hallway', 'f1-clubvote', 'f1-receipts', 'f1-ledger', 'f1-groupchat', 'f1-noticeboard', 'f2-ward', 'f2-commute', 'f2-union']
    let p = wealthy({ unlockedCards: [...STARTER_FACTS, ...facts], loadout: { factIds: [], counterIds: [], styleIds: [] } })
    for (const id of facts) p = toggleEquip(p, id)
    expect(p.loadout.factIds).toHaveLength(EQUIP_LIMITS.facts)
    expect(p.loadout.factIds).not.toContain('f2-union')
  })

  it('takes a card off the loadout when it is equipped twice', () => {
    const p = wealthy({ unlockedCards: [...STARTER_FACTS, 'f1-ledger'] })
    const on = toggleEquip(p, 'f1-ledger')
    expect(on.loadout.factIds).toContain('f1-ledger')
    expect(toggleEquip(on, 'f1-ledger').loadout.factIds).not.toContain('f1-ledger')
  })
})

describe('the character sheet', () => {
  it('spends points until it runs out, then stops at the cap', () => {
    let p = createProfile()
    expect(p.statPoints).toBeGreaterThan(0)
    const before = p.stats.logic
    p = spendStatPoint(p, 'logic')
    expect(p.stats.logic).toBe(before + 1)
    p = spendStatPoint(p, 'composure')
    expect(p.statPoints).toBe(0)
    // No points left: the same profile comes back, untouched.
    expect(spendStatPoint(p, 'logic')).toBe(p)
    const maxed = { ...p, statPoints: 5, stats: { ...p.stats, logic: STAT_CAP } }
    expect(spendStatPoint(maxed, 'logic')).toBe(maxed)
  })

  it('promotes the title once three matches are cleared at the new rank', () => {
    const rookie = createProfile()
    const cleared = { ...rookie, reputation: 400, history: [record(true), record(true), record(true)] }
    expect(titleFor(rookie)).toBe(highestUnlocked(0).titles[0])
    expect(titleFor({ ...cleared, history: [] })).toBe(highestUnlocked(400).titles[0])
    expect(titleFor(cleared)).toBe(highestUnlocked(400).titles[1])
  })
})

describe('settlement', () => {
  it('pays a loser enough to keep climbing', () => {
    const p = wealthy({ study: 0, credits: 100, history: [] })
    const summary = settleMatch(p, finished('away', 'evidence'), highestUnlocked(0))
    expect(summary.result.won).toBe(false)
    expect(summary.breakdown.reputation).toBeGreaterThan(0)
    expect(summary.breakdown.credits).toBeGreaterThan(0)
    expect(summary.breakdown.study).toBeGreaterThan(0)
    // Clout is the one thing a loss takes away, and it cannot go below zero.
    expect(summary.breakdown.clout).toBeLessThan(0)
    expect(summary.profile.clout).toBe(p.clout + summary.breakdown.clout)
    expect(summary.profile.reputation).toBe(p.reputation + summary.breakdown.reputation)
    expect(summary.promoted).toBeNull()
  })

  it('counts the rounds it played rather than the rounds available', () => {
    const long = settleMatch(wealthy(), finished('home', 'evidence'), highestUnlocked(0))
    const forfeit = settleMatch(wealthy(), finished('away', 'forfeit', { log: spoken(1, 5) }), highestUnlocked(0))
    expect(long.result.rounds).toBe(3)
    expect(forfeit.result.rounds).toBe(1)
    expect(long.breakdown.study).toBeGreaterThan(forfeit.breakdown.study)
  })

  it('detects the venue a win just opened', () => {
    const won = finished('home', 'evidence')
    const nowhere = settleMatch({ ...wealthy(), reputation: 0 }, won, highestUnlocked(0))
    expect(nowhere.promoted).toBeNull()
    // One tier-1 win short of the 320 reputation that opens the Community Hall.
    const near = { ...wealthy(), reputation: 300 }
    const settle = settleMatch(near, won, highestUnlocked(near.reputation))
    expect(settle.promoted?.tier).toBe(2)
    expect(settle.profile.reputation).toBeGreaterThan(320)
    // tierReached only ever moves up, so a bad loss cannot lock the player out of a rank.
    expect(settle.profile.tierReached).toBe(2)
    const demoted = settleMatch({ ...near, tierReached: 5 }, finished('away', 'evidence'), highestUnlocked(300))
    expect(demoted.profile.tierReached).toBe(5)
  })

  it('only hands out a stat point when the win is worth one', () => {
    const p = wealthy({ statPoints: 0, tierReached: 4 })
    expect(settleMatch(p, finished('home', 'evidence'), highestUnlocked(0)).breakdown.statPoint).toBe(false)
    expect(settleMatch(p, finished('home', 'evidence'), { ...highestUnlocked(0), tier: 1 }).profile.statPoints).toBe(0)
    const crowdPath = settleMatch(p, finished('home', 'crowd'), highestUnlocked(0))
    expect(crowdPath.breakdown.statPoint).toBe(true)
    expect(crowdPath.profile.statPoints).toBe(1)
    const atHome = settleMatch({ ...p, tierReached: 1 }, finished('home', 'evidence'), highestUnlocked(0))
    expect(atHome.breakdown.statPoint).toBe(true)
    expect(settleMatch(p, finished('away', 'crowd'), highestUnlocked(0)).breakdown.statPoint).toBe(false)
  })

  it('keeps the history short and reads wins back off it', () => {
    const crowded = { ...wealthy(), history: Array.from({ length: 60 }, () => ({ ...settleMatch(wealthy(), finished('home', 'evidence'), highestUnlocked(0)).result })) }
    const next = settleMatch(crowded, finished('home', 'evidence'), highestUnlocked(0))
    expect(next.profile.history).toHaveLength(40)
    expect(matchesWon(next.profile)).toBeGreaterThan(0)
  })
})

describe('the daily motion', () => {
  it('reproduces the same brief for the same tier and day', () => {
    const seed = generateMotion(1, 'daily:seed').seed
    const again = generateMotion(1, 'daily:seed')
    expect(again.seed).toBe(seed)
    expect(again.id).toBe(generateMotion(1, 'daily:seed').id)
    expect(generateMotion(1).title).toBe(generateMotion(1).title)
  })

  it('changes the brief across tiers and days', () => {
    const classroom = generateMotion(1, 'daily:seed')
    const summit = generateMotion(6, 'daily:seed')
    expect(classroom.id).not.toBe(summit.id)
    expect(summit.tier).toBe(6)
    expect(generateMotion(2).seed).not.toBe(generateMotion(3).seed)
  })

  it('ships a brief the judge and the HUD can both read', () => {
    for (const tier of [1, 2, 3, 4, 5, 6]) {
      const motion = generateMotion(tier, `daily:shape:${tier}`)
      expect(motion.keyTerms.length).toBeGreaterThan(2)
      expect(motion.sides.pro.length).toBeGreaterThan(3)
      expect(motion.sides.con).not.toBe(motion.sides.pro)
      expect(motion.context.length).toBeGreaterThan(30)
      expect(motion.domains.length).toBeGreaterThan(0)
    }
  })
})
