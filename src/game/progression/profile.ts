import type { AvatarConfig, CardKind, Loadout, MatchResult, MatchState, Stats } from '../types'
import { CARD_BY_ID, MAX_COUNTERS, MAX_FACTS, MAX_STYLES, STARTER_COUNTERS, STARTER_FACTS, STARTER_STYLES } from '../content/cards'
import { DEFAULT_AVATAR } from '../content/avatars'
import { VENUES, highestUnlocked, type Venue } from '../content/venues'

export const PROFILE_VERSION = 2
export const STAT_CAP = 12
/** Study Time accrues at one point per STUDY_REGEN_MS, and the Research stat shortens it. */
export const STUDY_REGEN_MS = 75_000
export const STUDY_CAP_BASE = 20
export const STUDY_GRANT_PER_ROUND = 2

const TITLES: Record<number, string> = {
  1: 'Student', 2: 'Club Captain', 3: 'Local Activist', 4: 'Organizer',
  5: 'Executive', 6: 'Consultant', 7: 'Junior Lawyer', 8: 'Prosecutor',
  9: 'Politician', 10: 'Senator', 11: 'Diplomat', 12: 'World Leader',
}

export interface Profile {
  version: number
  name: string
  createdAt: string
  updatedAt: string
  credits: number
  /** Study Time pool, in points; see studyTimeFor(). */
  study: number
  /** Timestamp used to accrue offline Study Time. */
  studyAt: number
  reputation: number
  clout: number
  /** Stat points not yet spent. */
  statPoints: number
  stats: Stats
  unlockedCards: string[]
  ownedAvatar: string[]
  avatar: AvatarConfig
  loadout: Loadout
  /** Highest venue tier reached, which may exceed what reputation currently allows after a demotion. */
  tierReached: number
  history: MatchResult[]
  /** Playback prefs for the authored voice library. A match has to stay playable with sound off. */
  voice: VoicePrefs
  seenTutorial: boolean
}

export interface VoicePrefs {
  muted: boolean
  /** 0..1, applied to rendered clips and to browser synthesis alike. */
  volume: number
  /** Speak lines that were never rendered (typed free text, missing clips) with the browser's voice. */
  synthFallback: boolean
}

export const VOICE_DEFAULTS: VoicePrefs = { muted: false, volume: 0.85, synthFallback: true }

export function createProfile(name = 'Rookie'): Profile {
  const now = Date.now()
  const unlocked = [...STARTER_FACTS, ...STARTER_COUNTERS, ...STARTER_STYLES]
  const base: Profile = {
    version: PROFILE_VERSION,
    name,
    createdAt: new Date(now).toISOString(),
    updatedAt: new Date(now).toISOString(),
    credits: 240,
    study: 14,
    studyAt: now,
    reputation: 0,
    clout: 10,
    statPoints: 2,
    stats: { logic: 3, charisma: 3, composure: 3, research: 3 },
    unlockedCards: unlocked,
    ownedAvatar: [DEFAULT_AVATAR.suitId, DEFAULT_AVATAR.accentId, DEFAULT_AVATAR.glassesId, DEFAULT_AVATAR.briefcaseId],
    avatar: { ...DEFAULT_AVATAR },
    loadout: {
      factIds: [...STARTER_FACTS],
      counterIds: [...STARTER_COUNTERS],
      styleIds: [...STARTER_STYLES],
    },
    tierReached: 1,
    history: [],
    voice: { ...VOICE_DEFAULTS },
    seenTutorial: false,
  }
  return base
}

/** Study Time accrues in real time; Research Speed increases both the rate and the cap. */
export function studyTimeFor(profile: Profile, now = Date.now()): number {
  const cap = studyCap(profile.stats.research)
  if (profile.study >= cap) return cap
  const rate = STUDY_REGEN_MS / (1 + (profile.stats.research - 3) * 0.14)
  const gained = Math.floor((now - profile.studyAt) / rate)
  return Math.min(cap, profile.study + Math.max(0, gained))
}

export function studyCap(research: number): number {
  return STUDY_CAP_BASE + research * 3
}

/** Rolls accrual into the stored profile so a reload never mints time twice. */
export function tickStudyTime(profile: Profile, now = Date.now()): Profile {
  const cap = studyCap(profile.stats.research)
  const rate = STUDY_REGEN_MS / (1 + (profile.stats.research - 3) * 0.14)
  const gained = Math.floor((now - profile.studyAt) / rate)
  if (gained <= 0) return profile
  const study = Math.min(cap, profile.study + gained)
  if (study === profile.study) return { ...profile, studyAt: now }
  return { ...profile, study: study, studyAt: profile.studyAt + gained * rate }
}

export function titleFor(profile: Profile): string {
  const cleared = profile.history.filter((h) => h.won).length
  const tierTitle = VENUES.find((v) => v.tier === highestUnlocked(profile.reputation).tier)
  if (!tierTitle) return TITLES[1]
  return cleared >= 3 ? tierTitle.titles[1] : tierTitle.titles[0]
}

export function rankLabel(clout: number): string {
  if (clout >= 400) return 'World Ranked'
  if (clout >= 220) return 'National Figure'
  if (clout >= 120) return 'Circuit Regular'
  if (clout >= 60) return 'Local Name'
  return 'Unknown'
}

export interface UnlockAttempt {
  ok: boolean
  reason?: string
  profile?: Profile
}

export function cardUnlockCost(profile: Profile, cardId: string): { credits: number; study: number } {
  const card = CARD_BY_ID[cardId]
  if (!card) return { credits: 0, study: 0 }
  const discount = Math.max(0.5, 1 - (profile.stats.research - 3) * 0.05)
  return {
    credits: Math.round(card.cost * (card.kind === 'fact' ? 1 : 1.15)),
    study: Math.round((6 + card.tier * 5) * discount),
  }
}

export function canUnlock(profile: Profile, cardId: string): UnlockAttempt {
  if (profile.unlockedCards.includes(cardId)) return { ok: false, reason: 'Already in the archive.' }
  const card = CARD_BY_ID[cardId]
  if (!card) return { ok: false, reason: 'Unknown card.' }
  const venue = highestUnlocked(profile.reputation)
  if (card.tier > venue.tier) return { ok: false, reason: `Requires Rank ${card.tier}: ${VENUES.find((v) => v.tier === card.tier)?.name ?? 'locked'}.` }
  const cost = cardUnlockCost(profile, cardId)
  if (profile.credits < cost.credits) return { ok: false, reason: `Needs ${cost.credits - profile.credits} more credits.` }
  if (studyTimeFor(profile) < cost.study) return { ok: false, reason: `Needs ${cost.study - studyTimeFor(profile)} more Study Time.` }
  return { ok: true }
}

export function unlockCard(profile: Profile, cardId: string): UnlockAttempt {
  const attempt = canUnlock(profile, cardId)
  if (!attempt.ok) return attempt
  const cost = cardUnlockCost(profile, cardId)
  const study = studyTimeFor(profile) - cost.study
  return {
    ok: true,
    profile: {
      ...profile,
      credits: profile.credits - cost.credits,
      study,
      unlockedCards: [...profile.unlockedCards, cardId],
      updatedAt: new Date().toISOString(),
    },
  }
}

export interface EquipLimits {
  facts: number
  counters: number
  styles: number
}

export const EQUIP_LIMITS: EquipLimits = { facts: MAX_FACTS, counters: MAX_COUNTERS, styles: MAX_STYLES }

const LIMIT_KEY: Record<CardKind, keyof EquipLimits> = { fact: 'facts', counter: 'counters', style: 'styles' }

export const equipCap = (kind: CardKind): number => EQUIP_LIMITS[LIMIT_KEY[kind]]

/** Only unlocked cards may be equipped; the loadout is what the judge measures against. */
/**
 * Carrying a card is a slot, not a flag: taking it back out is the same call as putting it in, and a
 * briefcase at its cap answers an addition by keeping the list as it was.
 */
export function toggleEquip(profile: Profile, cardId: string): Profile {
  const card = CARD_BY_ID[cardId]
  if (!card || !profile.unlockedCards.includes(cardId)) return profile
  const loadout: Loadout = { ...profile.loadout }
  const bucket = card.kind === 'fact' ? 'factIds' : card.kind === 'counter' ? 'counterIds' : 'styleIds'
  const list = loadout[bucket]
  loadout[bucket] = list.includes(cardId)
    ? list.filter((id) => id !== cardId)
    : [...list, cardId].slice(0, EQUIP_LIMITS[LIMIT_KEY[card.kind]])
  return { ...profile, loadout, updatedAt: new Date().toISOString() }
}

export function spendStatPoint(profile: Profile, stat: keyof Stats): Profile {
  if (profile.statPoints <= 0 || profile.stats[stat] >= STAT_CAP) return profile
  return {
    ...profile,
    statPoints: profile.statPoints - 1,
    stats: { ...profile.stats, [stat]: profile.stats[stat] + 1 },
    updatedAt: new Date().toISOString(),
  }
}

export interface SettleSummary {
  profile: Profile
  result: MatchResult
  breakdown: { reputation: number; credits: number; clout: number; study: number; statPoint: boolean }
  promoted: Venue | null
}

/**
 * Match rewards. Losing still pays research time and a little reputation, because a game
 * that only feeds you on wins turns the first hard rival into a wall.
 */
export function settleMatch(profile: Profile, state: MatchState, venue: Venue): SettleSummary {
  const won = state.winner === 'home'
  const diff = state.home.evidence - state.away.evidence
  const roundsPlayed = Math.max(1, Math.floor(state.log.length / 2))
  const crowdPull = Math.abs(state.crowd)

  const reputation = Math.round(
    (won ? 58 + venue.tier * 12 : 16 + venue.tier * 4) +
      Math.max(0, diff) * 1.1 +
      crowdPull * 0.22 +
      (state.winPath === 'composure' ? 12 : 0),
  )
  const credits = Math.round((won ? 46 : 18) + venue.tier * 9 + Math.max(0, diff) * 0.8 + roundsPlayed * 4)
  const clout = Math.round(won ? 6 + venue.tier * 2.5 + Math.max(0, diff) * 0.12 : -Math.max(2, 5 - venue.tier))
  const study = Math.round(STUDY_GRANT_PER_ROUND * roundsPlayed * (won ? 1.4 : 1))
  const statPoint = won && (state.winPath === 'crowd' || venue.tier >= profile.tierReached)

  const before = highestUnlocked(profile.reputation)
  const nextReputation = profile.reputation + reputation
  const after = highestUnlocked(nextReputation)
  const promoted = after.tier > before.tier ? after : null

  const result: MatchResult = {
    motionId: state.motion.id,
    won,
    path: state.winPath,
    rounds: roundsPlayed,
    reputation,
    clout,
    credits,
    at: new Date().toISOString(),
  }

  const next: Profile = {
    ...profile,
    reputation: nextReputation,
    credits: profile.credits + credits,
    clout: Math.max(0, profile.clout + clout),
    study: Math.min(studyCap(profile.stats.research), studyTimeFor(profile) + study),
    statPoints: profile.statPoints + (statPoint ? 1 : 0),
    tierReached: Math.max(profile.tierReached, after.tier),
    history: [result, ...profile.history].slice(0, 40),
    updatedAt: new Date().toISOString(),
  }

  return {
    profile: next,
    result,
    breakdown: { reputation, credits, clout, study, statPoint },
    promoted,
  }
}

export function matchesWon(profile: Profile): number {
  return profile.history.filter((h) => h.won).length
}

export function currentVenue(profile: Profile): Venue {
  return highestUnlocked(profile.reputation)
}

const STORAGE_KEY = 'gavel.profile.v2'

export function loadProfile(): Profile | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<Profile>
    if (parsed.version !== PROFILE_VERSION) return null
    const base = createProfile(parsed.name ?? 'Rookie')
    // Merge prefs field by field: a plain spread drops anything added after this profile was written.
    return { ...base, ...parsed, voice: { ...base.voice, ...parsed.voice } } as Profile
  } catch {
    return null
  }
}

export function saveProfile(profile: Profile): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile))
  } catch {
    // A blocked or full localStorage must not break a match in progress.
  }
}

export function clearProfile(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore
  }
}
