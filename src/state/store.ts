import { create } from 'zustand'
import type { BuiltArgument, FallacyType, MatchState, SeatId, Tone } from '../game/types'
import { matchReducer, type MatchAction } from '../game/match/reducer'
import { createMatch, type CompetitorSpec } from '../game/match/state'
import { createRivalSpec, validateLoadout } from '../game/match/ai'
import { composeBuilt, composeClosing, composeFreeText, leadBridge, type BuilderSelection } from '../game/match/compose'
import { generateMotion } from '../game/content/topics'
import { VENUE_BY_TIER, highestUnlocked, type Venue } from '../game/content/venues'
import { rivalsForTier } from '../game/content/personas'
import { CLOSING_LINES, PREMISE_FRAMES, REBUTTAL_LEADS } from '../game/content/rhetoric'
import { AVATAR_ITEMS, DEFAULT_AVATAR, effectiveStats, type AvatarSlot } from '../game/content/avatars'
import { CARD_BY_ID, styleById } from '../game/content/cards'
import { voiceForName } from '../game/content/voices'
import { Rng } from '../game/rng'
import {
  EQUIP_LIMITS,
  canUnlock,
  clearProfile,
  createProfile,
  equipCap,
  loadProfile,
  saveProfile,
  settleMatch,
  spendStatPoint,
  studyTimeFor,
  tickStudyTime,
  toggleEquip,
  unlockCard,
  VOICE_DEFAULTS,
  type Profile,
  type SettleSummary,
  type VoicePrefs,
} from '../game/progression/profile'
import { createResolver, type JudgeResolver } from '../game/judge'
import { stopSpeech } from '../game/audio'
import type { RemoteSnapshot } from '../net/api'

export type Screen = 'title' | 'library' | 'briefcase' | 'wardrobe' | 'stats' | 'venues' | 'arena' | 'results'

export type Seat = 'home' | 'away' | 'watching'

/** Everything the online transport tells the UI about the room this client is sitting in. */
export interface OnlineState {
  status: 'off' | 'connecting' | 'lobby' | 'live' | 'ended' | 'error'
  code: string | null
  you: Seat
  seats: { home: { name: string | null; ready: boolean }; away: { name: string | null; ready: boolean } } | null
  revision: number
  error: string | null
}

const OFFLINE: OnlineState = { status: 'off', code: null, you: 'watching', seats: null, revision: 0, error: null }

export interface Draft {
  mode: 'builder' | 'free'
  stance: 'pro' | 'con'
  premiseId: string
  factIds: string[]
  tone: Tone
  bridge: string
  /** Which suggested rebuttal lead `bridge` was filled from, so the quote can keep its own voice. */
  leadId: string | null
  freeText: string
}

/** One bench for the whole game: deterministic, offline, and the source of every spoken ruling. */
const BENCH = createResolver()

/**
 * How an online match reaches the server without `store.ts` importing the transport.
 *
 * The net layer registers this on first use and clears it on the way out. Indirection is the point: the
 * socket module reads the store to push snapshots in, and if the store also imported it, one of the two
 * would initialise as an empty module and the port would silently never arrive.
 */
export interface OnlinePort {
  submit: (argument: BuiltArgument) => void
  object: (counterId: string | null, fallacy: FallacyType | null) => void
  dismiss: () => void
  next: () => void
  draft: (draft: { freeText: string; factIds: string[] }) => void
  resign: () => void
  leave: () => void
  /**
   * A spending decision sent as intent, the same way a speech is. The local rules still run first so the hub
   * stays instant, and whatever the account ledger answers back replaces what this tab guessed.
   */
  progress: (action: Record<string, unknown>) => void
}

let port: OnlinePort | null = null
export const setOnlinePort = (next: OnlinePort | null) => {
  port = next
}

function persist(profile: Profile): Profile {
  const next = tickStudyTime(profile)
  saveProfile(next)
  return next
}

interface GavelState {
  screen: Screen
  /**
   * Who is deciding the match. `solo` runs the reducer in this tab; `online` treats the server's snapshot as
   * the only copy that counts, and every button becomes an intent.
   */
  mode: 'solo' | 'online'
  online: OnlineState
  profile: Profile
  study: number
  venue: Venue
  match: MatchState | null
  rival: { id: string; name: string; title: string } | null
  draft: Draft
  setDraft: (patch: Partial<Draft>) => void
  resolver: JudgeResolver
  /** Playback prefs for the authored voice library; read by the engine every time something speaks. */
  voice: VoicePrefs
  notice: string | null
  settle: SettleSummary | null

  setScreen: (screen: Screen) => void
  say: (message: string | null) => void
  refreshStudy: () => void

  unlock: (cardId: string) => void
  equip: (cardId: string) => void
  buy: (itemId: string) => void
  wear: (slot: AvatarSlot, itemId: string) => void
  setBody: (bodyId: string) => void
  raiseStat: (stat: keyof Profile['stats']) => void
  setVoice: (patch: Partial<VoicePrefs>) => void

  startMatch: (tier: number) => void
  /** Folds one server snapshot into the store: the room, the chair, and the result if there is one. */
  applyRemote: (snap: RemoteSnapshot) => void
  /** Adopts a profile the account ledger answered with, which is the same rules run in one place. */
  syncProfile: (incoming: Profile) => void
  setOnline: (patch: Partial<OnlineState>) => void
  act: (action: MatchAction) => void
  selection: () => BuilderSelection
  sendDraft: () => void
  raiseObjection: (counterId: string | null, fallacy: FallacyType | null) => void
  dismissVerdict: () => void
  nextRound: () => void
  forfeit: () => void
  viewRecord: () => void
  leaveArena: () => void
  wipe: () => void
}

function freshDraft(motionSeed: string, seat: SeatId, tones: Tone[], mood: Tone): Draft {
  const rng = new Rng(`${motionSeed}:draft:${seat}`)
  return {
    mode: 'builder',
    stance: 'pro',
    premiseId: rng.pick(PREMISE_FRAMES).id,
    factIds: [],
    tone: tones.includes(mood) ? mood : (tones[0] ?? mood),
    bridge: '',
    leadId: null,
    freeText: '',
  }
}

export const useGavel = create<GavelState>((set, get) => {
  const stored = loadProfile()
  const profile = stored ? tickStudyTime(stored) : createProfile()
  const tones = profile.loadout.styleIds.map((id) => styleById(id)?.tone).filter((t): t is Tone => !!t)
  let draftTimer = 0

  return {
    screen: 'title',
    mode: 'solo',
    online: { ...OFFLINE },
    profile,
    study: studyTimeFor(profile),
    venue: highestUnlocked(profile.reputation),
    match: null,
    rival: null,
    draft: freshDraft('boot', 'home', tones, 'measured'),
    resolver: BENCH,
    voice: { ...VOICE_DEFAULTS, ...profile.voice },
    notice: null,
    settle: null,

    setScreen: (screen) => set({ screen }),
    setDraft: (patch) => {
      set({ draft: { ...get().draft, ...patch } })
      // The server keeps each seat's unfinished words so an expired turn is read as *their* note rather than
      // a stranger's line. Debounced: typing is not a reason to write to the database on every keystroke.
      if (get().mode === 'online') {
        window.clearTimeout(draftTimer)
        draftTimer = window.setTimeout(() => {
          const d = get().draft
          port?.draft({ freeText: d.mode === 'free' ? d.freeText : '', factIds: d.factIds })
        }, 450)
      }
    },
    say: (notice) => {
      set({ notice })
      if (notice) window.setTimeout(() => { if (get().notice === notice) set({ notice: null }) }, 2600)
    },
    refreshStudy: () => {
      const study = studyTimeFor(get().profile)
      if (study !== get().study) set({ study })
    },

    unlock: (cardId) => {
      const attempt = canUnlock(get().profile, cardId)
      if (!attempt.ok) return get().say(attempt.reason ?? 'That card is not available yet.')
      const result = unlockCard(get().profile, cardId)
      if (!attempt.ok || !result.profile) return get().say(result.reason ?? 'That card is not available yet.')
      const next = persist(result.profile)
      set({ profile: next, study: studyTimeFor(next) })
      port?.progress({ kind: 'unlock', cardId })
    },

    equip: (cardId) => {
      const before = get().profile
      const card = CARD_BY_ID[cardId]
      if (!card || !before.unlockedCards.includes(cardId)) return get().say('Study that card before carrying it.')
      const bucket = card.kind === 'fact' ? 'factIds' : card.kind === 'counter' ? 'counterIds' : 'styleIds'
      // `toggleEquip` is the whole rule and reports nothing back, so the only way to know whether the slot
      // moved is to look at both sides of it. Same comparison on the server, same refusal wording.
      const wasCarrying = before.loadout[bucket].includes(cardId)
      const next = persist(toggleEquip(before, cardId))
      if (next.loadout[bucket].includes(cardId) === wasCarrying) {
        return get().say(`${card.name} did not fit — the briefcase caps at ${equipCap(card.kind)}.`)
      }
      set({ profile: next, draft: { ...get().draft, factIds: get().draft.factIds.filter((id) => next.loadout.factIds.includes(id)) } })
      port?.progress({ kind: 'equip', cardId })
    },

    buy: (itemId) => {
      const item = AVATAR_ITEMS.find((i) => i.id === itemId)
      const current = get().profile
      if (!item || current.ownedAvatar.includes(itemId)) return
      if (item.tier > highestUnlocked(current.reputation).tier) return get().say(`Rank ${item.tier} gear. Climb first.`)
      if (current.credits < item.price) return get().say(`Short ${item.price - current.credits} credits.`)
      const next = persist({
        ...current,
        credits: current.credits - item.price,
        ownedAvatar: [...current.ownedAvatar, itemId],
        avatar: { ...current.avatar, [`${item.slot}Id`]: itemId },
      })
      set({ profile: next })
      port?.progress({ kind: 'buy', itemId })
    },

    wear: (slot, itemId) => {
      const current = get().profile
      if (!current.ownedAvatar.includes(itemId)) return
      set({ profile: persist({ ...current, avatar: { ...current.avatar, [`${slot}Id`]: itemId } }) })
      port?.progress({ kind: 'wear', slot, itemId })
    },

    /** Which rigged body this tab renders. Cosmetic and unpriced, so it never reaches the ledger. */
    setBody: (bodyId) => {
      const current = get().profile
      set({ profile: persist({ ...current, avatar: { ...current.avatar, bodyId } }) })
    },

    raiseStat: (stat) => {
      const before = get().profile
      const next = persist(spendStatPoint(before, stat))
      set({ profile: next })
      if (next.statPoints !== before.statPoints) port?.progress({ kind: 'train', stat })
    },

    setVoice: (patch) => {
      const voice = { ...get().voice, ...patch }
      set({ voice, profile: persist({ ...get().profile, voice }) })
      port?.progress({ kind: 'voice', patch })
      // Muting has to land on the line already in the air, not only on the next one.
      if (voice.muted || voice.volume <= 0) stopSpeech()
    },

    startMatch: (tier) => {
      const profile = get().profile
      const venue = VENUE_BY_TIER[tier] ?? VENUE_BY_TIER[1]
      const check = validateLoadout(profile.loadout)
      if (!check.ok) {
        get().say(check.problems[0])
        return set({ screen: 'briefcase' })
      }
      const daily = generateMotion(venue.tier)
      const argued = profile.history.some((h) => h.motionId === daily.id)
      const motion = argued ? generateMotion(venue.tier, `${daily.seed}:rematch:${profile.history.length}`) : daily
      const rng = new Rng(`${motion.seed}:cast`)
      const pool = rivalsForTier(venue.tier)
      const persona = pool.length ? rng.pick(pool) : rivalsForTier(1)[0]

      const home: CompetitorSpec = {
        seat: 'home',
        name: profile.name,
        stats: effectiveStats(profile.stats, profile.ownedAvatar),
        loadout: profile.loadout,
        avatar: { ...DEFAULT_AVATAR, ...profile.avatar },
        personaId: null,
      }
      const match = createMatch({ motion, venue, home, away: createRivalSpec(persona, venue.tier, motion.seed), seed: motion.seed })
      const tones = profile.loadout.styleIds.map((id) => styleById(id)?.tone).filter((t): t is Tone => !!t)

      set({
        profile: persist(profile),
        mode: 'solo',
        online: { ...OFFLINE },
        venue,
        match,
        rival: { id: persona.id, name: persona.name, title: persona.title },
        draft: freshDraft(motion.seed, 'home', tones, match.mood),
        settle: null,
        screen: 'arena',
      })
    },

    setOnline: (patch) => set({ online: { ...get().online, ...patch } }),

    /**
     * The ledger's answer becomes this tab's save. A refusal arrives the same way as a success — with the
     * profile that was actually paid for — so a credit spent in another tab corrects this one rather than
     * leaving a button that looks like it worked.
     */
    syncProfile: (incoming) => {
      const next = persist(incoming)
      set({ profile: next, study: studyTimeFor(next), voice: { ...get().voice, ...next.voice } })
    },

    /**
     * A snapshot is the whole truth for one chair, and nothing in here recomputes a rule: the server already
     * decided, and a client that "helped" would be an opponent with a grudge. The local profile is only
     * written from the payout the server addressed to this seat, so progression cannot be minted at home.
     */
    applyRemote: (snap) => {
      const current = get()
      const seat = snap.you === 'home' || snap.you === 'away' ? snap.you : null
      const payout = snap.payout
      const state = snap.state
      const ended = snap.status === 'finished' || snap.status === 'abandoned'

      if (ended && payout?.profile) {
        const settled = payout.profile
        set({
          mode: 'online',
          match: state,
          venue: VENUE_BY_TIER[snap.tier] ?? current.venue,
          settle: {
            profile: persist(settled),
            result: payout.result,
            breakdown: payout.breakdown,
            promoted: payout.promoted ? VENUE_BY_TIER[payout.promoted.tier] ?? null : null,
          },
          profile: settled,
          study: studyTimeFor(settled),
          online: { ...current.online, status: 'ended', code: snap.code, you: snap.you, seats: snap.seats, revision: snap.revision, error: null },
        })
        return
      }

      const rivalName = seat ? snap.seats?.[seat === 'home' ? 'away' : 'home']?.name ?? null : snap.seats?.home?.name ?? null
      set({
        mode: 'online',
        match: state,
        venue: VENUE_BY_TIER[snap.tier] ?? current.venue,
        // `id` carries the voice the other chair speaks with, which is the only thing the cast lookup needs.
        rival: rivalName ? { id: voiceForName(rivalName), name: rivalName, title: 'Seated opposite' } : null,
        screen: state && snap.status === 'live' ? 'arena' : current.screen,
        settle: null,
        online: {
          status: snap.status === 'lobby' ? 'lobby' : snap.status === 'live' ? 'live' : current.online.status,
          code: snap.code,
          you: snap.you,
          seats: snap.seats,
          revision: snap.revision,
          error: null,
        },
      })
    },

    act: (action) => {
      // In an online match this tab is a witness, not a referee. A local reducer here would render a state
      // the server never produced, and the next snapshot would snap it back a frame later.
      if (get().mode === 'online') return
      const current = get().match
      if (!current) return
      const next = matchReducer(current, action)
      if (next === current) return
      if (!next.winner || current.winner) return set({ match: next })
      const summary = settleMatch(get().profile, next, get().venue)
      set({ match: next, settle: summary, profile: persist(summary.profile), study: studyTimeFor(summary.profile) })
    },

    selection: () => {
      const { draft, match } = get()
      const me = mySeat(get())
      const bridge = draft.bridge.trim()
      // A held lead still carrying the rival's exact headline is spoken as library pieces: two authored
      // halves around the rival's own clip. Edit the words and it degrades to synthesis, deliberately.
      const lead = draft.leadId ? REBUTTAL_LEADS.find((l) => l.id === draft.leadId) : undefined
      const rivalLast = match ? [...match.log].reverse().find((t) => t.argument.seat !== me) : undefined
      const shaped = lead && rivalLast ? leadBridge(lead, rivalLast.argument.headline) : null
      return {
        stance: match ? (me === 'away' ? match.away.side : match.home.side) : draft.stance,
        premiseId: draft.premiseId,
        factIds: draft.factIds.slice(0, 2),
        tone: draft.tone,
        bridge: bridge || undefined,
        bridgeClips: shaped && shaped.bridge === bridge ? shaped.bridgeClips : undefined,
      }
    },

    sendDraft: () => {
      const state = get()
      const match = state.match
      if (!match || match.phase !== 'speech' || match.active !== mySeat(state)) return
      const selection = state.selection()
      const closing = match.spotlight === mySeat(state) && selection.factIds.length > 0
      const argument = draftArgument(match, state.draft, selection, closing)
      if (argument.text.replace(/\W/g, '').length < 24) return get().say('Say something the bench can weigh.')
      // The same words, two destinations: this tab's reducer, or the process that owns the clock.
      if (state.mode === 'online') return port?.submit(argument)
      state.act({ type: 'submit', argument })
    },

    raiseObjection: (counterId, fallacy) => {
      const state = get()
      const match = state.match
      if (!state.venue.rules.objections) return
      if (!match || match.phase !== 'reveal' || match.active === mySeat(state) || match.interrupt) return
      if (state.mode === 'online') return port?.object(counterId, fallacy)
      get().act({ type: 'object', by: mySeat(state), counterId, fallacy })
    },

    dismissVerdict: () => (get().mode === 'online' ? port?.dismiss() : get().act({ type: 'dismiss' })),
    nextRound: () => (get().mode === 'online' ? port?.next() : get().act({ type: 'continue' })),
    forfeit: () => (get().mode === 'online' ? port?.resign() : get().act({ type: 'resign', by: mySeat(get()) })),
    viewRecord: () => set({ screen: 'results' }),
    leaveArena: () => {
      if (get().mode === 'online') port?.leave()
      set({ match: null, rival: null, settle: null, mode: 'solo', online: { ...OFFLINE }, screen: 'venues' })
    },
    wipe: () => {
      clearProfile()
      const profile = createProfile()
      set({
        profile,
        mode: 'solo',
        online: { ...OFFLINE },
        study: studyTimeFor(profile),
        venue: highestUnlocked(0),
        match: null,
        rival: null,
        settle: null,
        screen: 'title',
        resolver: BENCH,
        voice: { ...VOICE_DEFAULTS },
        draft: freshDraft('boot', 'home', [], 'measured'),
      })
    },
  }
})

/**
 * The chair this tab speaks from. Solo is always `home`; online it is whichever seat the server wrote the
 * player's id into, which is why nothing here infers it from who created the room.
 */
function mySeat(state: { mode: 'solo' | 'online'; online: OnlineState }): SeatId {
  const seat = state.online.you
  return state.mode === 'online' && (seat === 'home' || seat === 'away') ? seat : 'home'
}

function draftArgument(
  match: MatchState,
  draft: Draft,
  selection: BuilderSelection,
  closing: boolean,
): BuiltArgument {
  const rng = new Rng(`${match.motion.seed}:close:${match.log.length}`)
  if (closing) return composeClosing('home', match.round, match.motion, selection, rng.pick(CLOSING_LINES))
  if (draft.mode === 'free') return composeFreeText('home', match.round, draft.freeText, draft.tone, selection.factIds)
  return composeBuilt('home', match.round, match.motion, selection)
}

export const BRIEFCASE_LIMITS = EQUIP_LIMITS
