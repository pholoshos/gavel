/**
 * The server half of GAVEL, authored in the game's own source.
 *
 * The rules of this game live in `src/game/` as pure data — no DOM, no three, no sockets — so an
 * authoritative backend can run *this* module instead of a second translation of the rules that
 * would silently drift from the client. `npm run engine:bundle` compiles it into one `.mjs` file
 * that the Express app imports, which means a motion, a verdict, or a credit cost can only ever be
 * defined once, in the code the vitest suite already covers.
 *
 * Everything the network can hand in arrives through `sanitizeProfile` or `applyProgress`, and both
 * clamp rather than trust: a document from Mongo or a PUT from a browser is treated the same way,
 * because either one may have been edited by someone who does not own those credits.
 */
import type { AvatarConfig, BuiltArgument, Loadout, MatchState, SeatId, Stats, Tone } from '../game/types'
import { matchReducer, needsScoring, type MatchAction } from '../game/match/reducer'
import { createMatch, opponentOf, type CompetitorSpec } from '../game/match/state'
import { judgeRequest } from '../game/match/request'
import { createResolver } from '../game/judge'
import { bucketFor } from '../game/judge/buckets'
import { createRivalSpec, validateLoadout } from '../game/match/ai'
import { generateMotion } from '../game/content/topics'
import { VENUES, VENUE_BY_TIER, highestUnlocked } from '../game/content/venues'
import { AVATAR_ITEMS, DEFAULT_AVATAR, effectiveStats } from '../game/content/avatars'
import { CARD_BY_ID, MAX_COUNTERS, MAX_FACTS, MAX_STYLES, factById, styleById } from '../game/content/cards'
import { PERSONAS, personaById, rivalsForTier } from '../game/content/personas'
import { Rng } from '../game/rng'
import * as p from '../game/progression/profile'

export const ENGINE_VERSION = 'gavel-engine/1'

export { PROFILE_VERSION, EQUIP_LIMITS, STAT_CAP, VOICE_DEFAULTS } from '../game/progression/profile'
export { VENUES, VENUE_BY_TIER, highestUnlocked } from '../game/content/venues'
export { CARD_BY_ID, MAX_COUNTERS, MAX_FACTS, MAX_STYLES, MIN_BRIEFCASE } from '../game/content/cards'
export { PERSONAS, personaById, rivalsForTier } from '../game/content/personas'
export { todayKey } from '../game/rng'
export { matchReducer, needsScoring, bucketFor, validateLoadout }
export { stallSpeech, chairCut, revealSeconds } from '../game/match/timeout'
export type { MatchAction } from '../game/match/reducer'
export type { MatchState, BuiltArgument, JudgeVerdict } from '../game/types'
export type { Profile } from '../game/progression/profile'

const clampInt = (value: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.round(n)))
}

const idList = (value: unknown, allowed: Set<string> | null, max: number): string[] => {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const raw of value) {
    const id = typeof raw === 'string' ? raw : ''
    if (!id || out.includes(id)) continue
    if (allowed && !allowed.has(id)) continue
    out.push(id)
    if (out.length >= max) break
  }
  return out
}

const CARD_IDS = new Set(Object.keys(CARD_BY_ID))
const ITEM_IDS = new Set(AVATAR_ITEMS.map((i) => i.id))

/**
 * What goes in a slot list.
 *
 * A document that never named a loadout keeps the one the rules start a player with; a document that named
 * one keeps only the ids that exist. The difference matters: the first is a new account, the second is
 * somebody editing the save, and an empty list from an edit must not silently restock the briefcase.
 */
function slotList(given: unknown, fallback: string[], kind: 'fact' | 'counter' | 'style', max: number): string[] {
  if (!Array.isArray(given)) return fallback
  return idList(given, CARD_IDS, max).filter((id) => CARD_BY_ID[id]?.kind === kind)
}

/**
 * A Profile is what the server stores, so every field must survive a hand-edited document. Unknown
 * card ids are dropped rather than kept: an id that does not exist cannot be scored, and a loadout
 * carrying it would burn a turn on a speech the bench reads as nothing.
 */
export function sanitizeProfile(input: unknown, fallbackName = 'Rookie'): p.Profile {
  const raw = (input && typeof input === 'object' ? input : {}) as Partial<p.Profile>
  const base = p.createProfile(typeof raw.name === 'string' ? raw.name : fallbackName)
  const stats = (raw.stats ?? {}) as Partial<Stats>
  const loadout = (raw.loadout ?? {}) as Partial<Loadout>
  const avatar = (raw.avatar ?? {}) as Partial<AvatarConfig>
  const voice = (raw.voice ?? {}) as Partial<p.VoicePrefs>
  const unlocked = idList(raw.unlockedCards, CARD_IDS, 400)
  const reached = clampInt(raw.tierReached, 1, VENUES.length, 1)

  return {
    ...base,
    version: p.PROFILE_VERSION,
    name: (typeof raw.name === 'string' ? raw.name.trim() : '').slice(0, 24) || fallbackName,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : base.createdAt,
    updatedAt: new Date().toISOString(),
    // Currency and standings are the whole point of an account, so they are clamped to the ranges
    // the rules can actually produce rather than passed through.
    credits: clampInt(raw.credits, 0, 250_000, base.credits),
    study: clampInt(raw.study, 0, p.studyCap(clampInt(stats.research, 1, p.STAT_CAP, 3)), base.study),
    studyAt: Number.isFinite(raw.studyAt) ? Number(raw.studyAt) : Date.now(),
    reputation: clampInt(raw.reputation, 0, 10_000_000, 0),
    // The fallback is what the rules mint a player with, not zero. A stored document that never named these
    // fields is a fresh account, and a fresh account online has to start with the same ledger as a fresh one
    // in solo — otherwise the first thing a new player finds is that training is unaffordable at zero points.
    clout: clampInt(raw.clout, 0, 1_000_000, base.clout),
    statPoints: clampInt(raw.statPoints, 0, 400, base.statPoints),
    stats: {
      logic: clampInt(stats.logic, 1, p.STAT_CAP, base.stats.logic),
      charisma: clampInt(stats.charisma, 1, p.STAT_CAP, base.stats.charisma),
      composure: clampInt(stats.composure, 1, p.STAT_CAP, base.stats.composure),
      research: clampInt(stats.research, 1, p.STAT_CAP, base.stats.research),
    },
    unlockedCards: unlocked.length ? unlocked : base.unlockedCards,
    ownedAvatar: idList(raw.ownedAvatar, ITEM_IDS, 200),
    avatar: { ...DEFAULT_AVATAR, ...pickKnown(avatar, DEFAULT_AVATAR) },
    loadout: {
      factIds: slotList(loadout.factIds, base.loadout.factIds, 'fact', MAX_FACTS),
      counterIds: slotList(loadout.counterIds, base.loadout.counterIds, 'counter', MAX_COUNTERS),
      styleIds: slotList(loadout.styleIds, base.loadout.styleIds, 'style', MAX_STYLES),
    },
    tierReached: reached,
    history: Array.isArray(raw.history) ? raw.history.slice(0, 60).map(sanitizeResult).filter((r): r is NonNullable<typeof r> => !!r) : [],
    voice: {
      muted: !!voice.muted,
      volume: Math.min(1, Math.max(0, Number.isFinite(voice.volume) ? Number(voice.volume) : p.VOICE_DEFAULTS.volume)),
      synthFallback: voice.synthFallback !== false,
    },
    seenTutorial: !!raw.seenTutorial,
  }
}

function pickKnown<T extends object>(given: T, schema: T): Partial<T> {
  const out: Partial<T> = {}
  for (const key of Object.keys(schema) as (keyof T)[]) {
    const value = given?.[key]
    if (typeof value === 'string' && value) out[key] = value as T[keyof T]
  }
  return out
}

function sanitizeResult(raw: unknown) {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  return {
    motionId: String(r.motionId ?? '').slice(0, 64),
    won: !!r.won,
    path: (['evidence', 'composure', 'crowd', 'forfeit', 'decision'] as const).includes(r.path as never) ? (r.path as never) : null,
    rounds: clampInt(r.rounds, 0, 12, 0),
    reputation: clampInt(r.reputation, -500, 500, 0),
    clout: clampInt(r.clout, -500, 500, 0),
    credits: clampInt(r.credits, -500, 5000, 0),
    at: typeof r.at === 'string' ? r.at : new Date().toISOString(),
  }
}

export interface ProgressResult {
  ok: boolean
  profile: p.Profile
  message: string
}

/**
 * Study, equip, train, buy, wear — the same four rules the single-player store runs, reached through
 * the same functions. An online client sends intent, never a result, so progression cannot be minted
 * by PUTting a profile with a large number in it.
 */
export function applyProgress(input: unknown, action: unknown, now = Date.now()): ProgressResult {
  const profile = p.tickStudyTime(sanitizeProfile(input), now)
  const act = (action ?? {}) as Record<string, any>
  const say = (message: string): ProgressResult => ({ ok: false, profile, message })

  switch (act.kind) {
    case 'unlock': {
      const attempt = p.canUnlock(profile, String(act.cardId ?? ''))
      if (!attempt.ok) return say(attempt.reason ?? 'That card is not available yet.')
      const result = p.unlockCard(profile, String(act.cardId ?? ''))
      if (!result.ok || !result.profile) return say(result.reason ?? 'That card is not available yet.')
      return { ok: true, profile: result.profile, message: `${CARD_BY_ID[String(act.cardId)]?.name ?? 'Card'} is in the archive.` }
    }
    case 'equip': {
      const card = CARD_BY_ID[String(act.cardId ?? '')]
      if (!card) return say('That card does not exist.')
      if (!profile.unlockedCards.includes(card.id)) return say('Study that card before carrying it.')
      const key = card.kind === 'fact' ? 'factIds' : card.kind === 'counter' ? 'counterIds' : 'styleIds'
      // A toggle reports nothing, so taking a card out and failing to add one look identical unless the slot
      // is read on both sides of the call. Same comparison the hub makes, so the two never disagree.
      const wasCarrying = profile.loadout[key].includes(card.id)
      const next = p.toggleEquip(profile, card.id)
      if (next.loadout[key].includes(card.id) === wasCarrying) {
        return { ok: false, profile: next, message: `${card.name} did not fit — the briefcase caps at ${p.equipCap(card.kind)}.` }
      }
      return { ok: true, profile: next, message: `${card.name} ${card.kind === 'style' ? 'equipped' : 'packed'}.` }
    }
    case 'train': {
      const stat = String(act.stat ?? '') as keyof Stats
      if (!['logic', 'charisma', 'composure', 'research'].includes(stat)) return say('Unknown stat.')
      const next = p.spendStatPoint(profile, stat)
      if (next === profile || next.statPoints === profile.statPoints) return say('No training points left to spend.')
      return { ok: true, profile: next, message: `${stat} is now ${next.stats[stat]}.` }
    }
    case 'buy': {
      const item = AVATAR_ITEMS.find((i) => i.id === act.itemId)
      if (!item) return say('No such item.')
      if (profile.ownedAvatar.includes(item.id)) return say('You already own that.')
      if (item.tier > highestUnlocked(profile.reputation).tier) return say(`Rank ${item.tier} gear. Climb first.`)
      if (profile.credits < item.price) return say(`Short ${item.price - profile.credits} credits.`)
      const next: p.Profile = {
        ...profile,
        credits: profile.credits - item.price,
        ownedAvatar: [...profile.ownedAvatar, item.id],
        avatar: { ...profile.avatar, [`${item.slot}Id`]: item.id },
        updatedAt: new Date().toISOString(),
      }
      return { ok: true, profile: next, message: `${item.name} purchased.` }
    }
    case 'wear': {
      const itemId = String(act.itemId ?? '')
      if (!profile.ownedAvatar.includes(itemId)) return say('You do not own that.')
      const allowed = ['bodyId', 'suitId', 'accentId', 'glassesId', 'briefcaseId']
      const slot = String(act.slot ?? '')
      const key = (slot === 'body' ? 'bodyId' : `${slot}Id`) as keyof AvatarConfig
      if (!allowed.includes(key as string)) return say('Unknown slot.')
      return { ok: true, profile: { ...profile, avatar: { ...profile.avatar, [key]: itemId }, updatedAt: new Date().toISOString() }, message: 'Changed.' }
    }
    case 'rename': {
      const name = String(act.name ?? '').trim().slice(0, 24)
      if (!name) return say('Pick a name.')
      return { ok: true, profile: { ...profile, name, updatedAt: new Date().toISOString() }, message: `You are now ${name}.` }
    }
    case 'voice': {
      const patch = (act.patch ?? {}) as Partial<p.VoicePrefs>
      const voice = {
        ...profile.voice,
        ...(typeof patch.muted === 'boolean' ? { muted: patch.muted } : {}),
        ...(Number.isFinite(patch.volume) ? { volume: Math.min(1, Math.max(0, Number(patch.volume))) } : {}),
        ...(typeof patch.synthFallback === 'boolean' ? { synthFallback: patch.synthFallback } : {}),
      }
      return { ok: true, profile: { ...profile, voice, updatedAt: new Date().toISOString() }, message: '' }
    }
    case 'tutorial':
      return { ok: true, profile: { ...profile, seenTutorial: true, updatedAt: new Date().toISOString() }, message: '' }
    default:
      return say('Unknown progression action.')
  }
}

export function briefcaseReady(loadout: Loadout): { ok: boolean; problems: string[] } {
  return validateLoadout(loadout)
}

/**
 * The stored profile with real-time Study Time rolled in, once.
 *
 * Roll-up has to happen somewhere central: accrue it in the read path and a client that asks twice
 * spends the same seconds twice, accrue it nowhere and an idle account loses its research time. Every
 * write path here ticks first, so this is what a route hands back on a GET.
 */
export function accountSnapshot(input: unknown, now = Date.now()): p.Profile {
  return p.tickStudyTime(sanitizeProfile(input), now)
}

/** Motion for a rank. Omit `seed` for the daily motion; both players on a day get the same one. */
export function motionFor(tier: number, seed?: string) {
  return generateMotion(clampInt(tier, 1, VENUES.length, 1), seed)
}

/**
 * What one account contributes to a match. `personaId` is null for a human; the rival path keeps
 * solo play and an abandoned online match working through the identical code path.
 */
export function competitorFrom(account: unknown, seat: SeatId, name?: string): CompetitorSpec {
  const profile = sanitizeProfile(account, name)
  return {
    seat,
    name: profile.name,
    stats: effectiveStats(profile.stats, profile.ownedAvatar),
    loadout: profile.loadout,
    avatar: { ...DEFAULT_AVATAR, ...profile.avatar },
    personaId: null,
  }
}

export interface OpenArgs {
  tier: number
  /** The shared seed. Both seats must derive the same sides and mood, so it comes from the server. */
  seed: string
  home: unknown
  away: unknown
  /** Set when the away seat is the game's own rival rather than a person. */
  awayPersona?: string | null
}

export function openMatch(args: OpenArgs): { state: MatchState; motion: ReturnType<typeof generateMotion>; venue: (typeof VENUES)[number] } {
  const venue = VENUE_BY_TIER[clampInt(args.tier, 1, VENUES.length, 1)] ?? VENUE_BY_TIER[1]
  const motion = motionFor(venue.tier, args.seed)
  const home = competitorFrom(args.home, 'home')
  const away =
    args.awayPersona && !args.away
      ? createRivalSpec(personaById(args.awayPersona) ?? rivalsForTier(venue.tier)[0], venue.tier, motion.seed)
      : competitorFrom(args.away, 'away')

  const state = createMatch({ motion, venue, home, away, seed: motion.seed })
  // createMatch takes the first speaker's rate from the home seat; online both sides are humans, and
  // each client renders the other's pace from the same stored numbers, so it stays symmetric.
  return { state, motion, venue }
}

const BENCH = createResolver()

/** The bench's ruling for the speech currently being delivered. Null between turns. */
export function judgeTurn(state: MatchState): Promise<import('../game/types').JudgeVerdict | null> {
  const venue = VENUE_BY_TIER[state.motion.tier] ?? VENUE_BY_TIER[1]
  const request = judgeRequest(state, venue)
  if (!request) return Promise.resolve(null)
  return BENCH.score(request)
}

/** Deterministic so two processes asked the same question return the same comment. */
export function bucketOf(verdict: { scores: import('../game/types').ScoreCard; flags: import('../game/types').JudgeFlag[] }) {
  return bucketFor(verdict.scores, verdict.flags)
}

export function reduce(state: MatchState, action: MatchAction): MatchState {
  return matchReducer(state, action)
}

/**
 * `settleMatch` reads the match from the player's own seat, which is what solo play always is. Two
 * humans need the same rule seen from the other chair, so the away seat settles against a mirrored
 * view rather than a second payout formula that could drift from the first.
 */
function fromSeat(state: MatchState, seat: SeatId): MatchState {
  if (seat === 'home') return state
  return {
    ...state,
    home: state.away,
    away: state.home,
    winner: state.winner ? opponentOf(state.winner) : null,
    crowd: -state.crowd,
  }
}

export function settle(account: unknown, state: MatchState, seat: SeatId = 'home') {
  const profile = sanitizeProfile(account)
  const mirrored = fromSeat(state, seat)
  const venue = VENUE_BY_TIER[mirrored.motion.tier] ?? VENUE_BY_TIER[1]
  return p.settleMatch(profile, mirrored, venue)
}

/**
 * The narrow record a result needs. Kept small so a match document stored for the leaderboard does
 * not have to carry the whole transcript, and so a client can render a result without the state.
 */
export function summarize(state: MatchState) {
  const winner = state.winner
  return {
    finished: state.phase === 'finished',
    winner,
    loser: winner ? opponentOf(winner) : null,
    path: state.winPath,
    rounds: state.round,
    crowd: state.crowd,
    evidence: { home: state.home.evidence, away: state.away.evidence },
    composure: { home: state.home.composure, away: state.away.composure },
    turns: state.log.map((t) => ({
      seat: t.argument.seat,
      round: t.round,
      intent: t.argument.intent,
      facts: t.argument.factIds,
      tone: t.argument.tone,
      scores: t.verdict.scores,
      evidence: t.verdict.evidence,
      crowd: t.verdict.crowdSwing,
      fallacies: t.verdict.fallacies,
      flags: t.verdict.flags,
      comment: t.verdict.comment,
      coaching: t.verdict.coaching,
    })),
  }
}

/** A rival briefcase for the tier, used when a live match has to fall back to the AI. */
export function rivalFor(tier: number, seed: string, personaId?: string | null) {
  const safeTier = clampInt(tier, 1, VENUES.length, 1)
  const pool = rivalsForTier(safeTier)
  const persona = (personaId ? personaById(personaId) : null) ?? (pool.length ? new Rng(`${seed}:cast`).pick(pool) : PERSONAS[0])
  return { persona, spec: createRivalSpec(persona, safeTier, seed) }
}

/** Whether an argument cites only cards that account actually carries — the server's only input check. */
export function argumentLegal(argument: BuiltArgument | undefined | null, carrier: unknown): boolean {
  if (!argument || typeof argument.text !== 'string') return false
  if (argument.text.length === 0 || argument.text.length > 2400) return false
  if (!Array.isArray(argument.factIds)) return false
  const profile = sanitizeProfile(carrier)
  return argument.factIds.every((id) => profile.loadout.factIds.includes(id) && !!factById(id))
}

const TONES = ['measured', 'emotional', 'empirical', 'aggressive', 'witty', 'academic'] as const
const MAX_CLIPS = 24

/**
 * The one place a speech submitted over a network becomes something the reducer may hold.
 *
 * A browser-built argument is a UI artifact, not an authority: the seat and round belong to the match, the
 * citations to the briefcase, and the tone to the list of them. Everything else is the speaker's prose and
 * is kept, because the bench has to read what they actually said. Clips keep their text — that is what the
 * room plays back, hashed to a file name the player cannot steer — but they are counted and capped, so a
 * submitted argument cannot become a payload carrier for the next player's browser.
 */
export function buildSubmission(
  raw: unknown,
  ctx: { seat: SeatId; round: number; carrier: unknown; closing?: boolean },
): BuiltArgument | null {
  if (!raw || typeof raw !== 'object') return null
  const given = raw as Record<string, any>
  const text = typeof given.text === 'string' ? given.text.replace(/\s+/g, ' ').trim().slice(0, 2400) : ''
  // The same floor the single-player send button enforces, so a turn cannot be spent on punctuation.
  if (text.replace(/\W/g, '').length < 24) return null
  const profile = sanitizeProfile(ctx.carrier)
  const carried = profile.loadout.factIds
  const factIds = idList(given.factIds, null, MAX_FACTS).filter((id) => factById(id) && carried.includes(id))
  const clips = Array.isArray(given.clips)
    ? given.clips
        .filter((c: any) => c && typeof c.text === 'string' && c.text.trim())
        .slice(0, MAX_CLIPS)
        .map((c: any) => ({
          text: String(c.text).slice(0, 600),
          key: typeof c.key === 'string' ? c.key.slice(0, 96) : null,
          ...(c.voice === 'rival' || c.voice === 'self' ? { voice: c.voice } : {}),
        }))
    : []
  const headline = typeof given.headline === 'string' ? given.headline.replace(/\s+/g, ' ').trim().slice(0, 90) : ''
  const template = given.template && typeof given.template === 'object'
    ? {
        stance: String(given.template.stance ?? '').slice(0, 24),
        premise: String(given.template.premise ?? '').slice(0, 240),
        factIds: idList(given.template.factIds, null, MAX_FACTS).filter((id) => factById(id) && carried.includes(id)),
        tone: TONES.includes(given.template.tone) ? given.template.tone : 'measured',
      }
    : null
  // A register is a card you carry, not a costume: the crowd mood rewards one tone per round, and
  // delivering in a style nobody studied would be free points bought with a keystroke.
  const styles = profile.loadout.styleIds.map((id) => styleById(id)?.tone).filter((t): t is Tone => !!t)
  const claimed = TONES.includes(given.tone) ? (given.tone as Tone) : null

  return {
    id: typeof given.id === 'string' ? given.id.slice(0, 64) : `${ctx.seat}-${ctx.round}-${clipSeed(text)}`,
    seat: ctx.seat,
    intent: ctx.closing && given.intent === 'closing' ? 'closing' : (ctx.round === 1 ? 'open' : 'rebut'),
    text,
    clips: clips.length ? clips : [{ text, key: null }],
    headline: headline || `${text.slice(0, 64)}${text.length > 64 ? '…' : ''}`,
    template,
    factIds,
    tone: claimed && styles.includes(claimed) ? claimed : (styles[0] ?? 'measured'),
    round: ctx.round,
  }
}

const clipSeed = (text: string) => {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}
