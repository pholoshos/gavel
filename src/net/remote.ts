/**
 * The online match, from this chair's point of view.
 *
 * Two jobs, and neither of them is judging. First: turn the store's buttons into intents and fold whatever
 * snapshot comes back into the store, keeping only the newest revision so a late-arriving push cannot
 * overwrite a state the client has already moved past. Second: keep the room in sync across a dropped
 * connection, which is a resync rather than a forfeit — the server holds the seat for its reconnect window
 * precisely so that a phone switching networks does not lose a match it was winning.
 *
 * Every intent has two transports. The socket is preferred; when it is down the same call goes out over REST
 * with the same payload, so a locked-down network plays the same game slowly rather than not at all.
 */
import { useGavel, setOnlinePort } from '../state/store'
import { PUSHES, connect, disconnect, on, onStatus, send } from './socket'
import * as api from './api'
import type { RemoteSnapshot } from './api'
import type { BuiltArgument, FallacyType } from '../game/types'
import type { Profile } from '../game/progression/profile'

let installed = false

/** The message went nowhere. Say so in the arena's own banner instead of leaving a dead button. */
function refuse(error?: string): void {
  useGavel.getState().say(error || 'The room did not take that.')
}

function accept(snapshot: RemoteSnapshot | undefined | null): void {
  if (!snapshot) return
  const online = useGavel.getState().online
  // Out-of-order pushes are normal after a resync: the ack to the message I sent can arrive before the push
  // from the action that caused it, and either one is only useful if it is the newer of the two.
  if (online.revision && snapshot.revision < online.revision) return
  if (snapshot.status === 'lobby' || snapshot.status === 'live') rememberRoom(snapshot.code)
  if (snapshot.status === 'finished' || snapshot.status === 'abandoned') rememberRoom('')
  useGavel.getState().applyRemote(snapshot)
}

/**
 * The room this tab was last sitting in, kept in sessionStorage rather than the saved profile: it is a
 * location, not progression, and it should die with the tab rather than reappear on someone else's device.
 */
const ROOM_KEY = 'gavel.room'

function rememberRoom(code: string): void {
  try {
    if (code) window.sessionStorage.setItem(ROOM_KEY, code)
    else window.sessionStorage.removeItem(ROOM_KEY)
  } catch {
    // Nothing to resume from if storage is blocked, which is the same as a reload having never happened.
  }
}

export function lastRoom(): string {
  try {
    return window.sessionStorage.getItem(ROOM_KEY) || ''
  } catch {
    return ''
  }
}

/**
 * Take the chair back after a reload. The server held it for the reconnect window, so the match, the draft
 * and the clock are still there — this is a seat returning, not a match resuming from a save.
 */
export async function resumeRoom(): Promise<RemoteSnapshot | null> {
  const code = lastRoom()
  if (!code) return null
  const snap = await joinByCode(code)
  return snap
}

/** Send an intent, preferring the socket, and take the returned snapshot as the word of the server. */
async function intent(event: Parameters<typeof send>[0], payload: Record<string, unknown> = {}): Promise<RemoteSnapshot | null> {
  const online = useGavel.getState().online
  const code = online.code
  const body = { ...(code ? { code } : {}), ...payload }
  const ack = await send(event, body)
  if (ack.ok) {
    accept(ack.snapshot)
    return ack.snapshot ?? null
  }
  return null
}

/** REST twins for each intent, so a tab that cannot hold a websocket is still a player. */
async function rest(event: string, payload: Record<string, unknown>): Promise<RemoteSnapshot | null> {
  const code = useGavel.getState().online.code || ''
  try {
    switch (event) {
      case 'gavel:create': return await api.createDuel(Number(payload.tier) || 1)
      case 'gavel:find': return await api.quickDuel(Number(payload.tier) || 1)
      case 'gavel:invite': return await api.joinDuel(String(payload.code || ''))
      case 'gavel:ready': return await api.readyDuel(code, payload.wants !== false)
      case 'gavel:submit': return await api.sendAction(code, { type: 'submit', argument: payload.argument })
      case 'gavel:object': return await api.sendAction(code, { type: 'object', fallacy: payload.fallacy, counterId: payload.counterId })
      case 'gavel:dismiss': return await api.sendAction(code, { type: 'dismiss' })
      case 'gavel:next': return await api.sendAction(code, { type: 'next' })
      case 'gavel:draft': return await api.sendAction(code, { type: 'draft', draft: payload.draft })
      case 'gavel:resign': return await api.sendAction(code, { type: 'resign' })
      case 'gavel:state': return await api.fetchMatch(code)
      default: return null
    }
  } catch (err) {
    refuse((err as api.ServerError).message)
    return null
  }
}

/** Socket first, REST when the socket cannot answer. Both paths return the server's own snapshot. */
async function ask(event: Parameters<typeof send>[0], payload: Record<string, unknown> = {}): Promise<RemoteSnapshot | null> {
  const viaSocket = await intent(event, payload)
  if (viaSocket) return viaSocket
  const online = useGavel.getState().online
  if (event === 'gavel:dismiss' || event === 'gavel:next') return null
  if (online.status === 'off') return null
  return rest(event, payload)
}

// ---- the account -----------------------------------------------------------

/**
 * The account the room will actually play with.
 *
 * A signed-in profile belongs to the server, because that is the copy that gets seated and paid; this tab's
 * save is a cache of it. The one thing that must not happen quietly is a career being overwritten by the
 * blank account the backend writes the first time somebody signs in, so an unsynced local save is kept and
 * the desk says which one is in play.
 */
export async function pullAccount(): Promise<void> {
  if (!api.signedIn()) return
  const store = useGavel.getState()
  try {
    const account = await api.fetchAccount()
    if (!account?.profile) return
    if (!account.profile.history.length && store.profile.history.length) {
      store.say('This account has not debated here yet — your solo career stays on this device.')
      return
    }
    store.syncProfile(account.profile as Profile)
  } catch (err) {
    refuse((err as api.ServerError).message)
  }
}

/**
 * Spend on the ledger, then adopt whatever the ledger says was spent. Applying the local rules first is what
 * keeps the hub instant; the answer arriving afterwards is what stops a second copy of the truth from existing
 * — and a refusal carries the corrected profile, so a credit used in another tab cannot stay spent here too.
 */
export async function progress(action: Record<string, unknown>): Promise<void> {
  if (!api.signedIn()) return
  try {
    const res = await api.sendProgress(action)
    if (res.profile) useGavel.getState().syncProfile(res.profile)
    if (!res.success && res.message) useGavel.getState().say(res.message)
  } catch (err) {
    const given = (err as api.ServerError).body as { profile?: Profile } | null
    if (given?.profile) useGavel.getState().syncProfile(given.profile)
    refuse((err as api.ServerError).message)
  }
}

// ---- the queue -------------------------------------------------------------

/** Quickmatch at a rank: the oldest open lobby there, or a fresh one this player can hand out a code for. */
export async function queue(tier: number): Promise<RemoteSnapshot | null> {
  const store = useGavel.getState()
  const packed = await api.fetchAccount().catch(() => null)
  if (packed && !packed.briefcase.ok) {
    store.say(packed.briefcase.problems[0] || 'Pack a briefcase before you enter a room.')
    store.setScreen('briefcase')
    return null
  }
  store.setOnline({ status: 'connecting', error: null, you: 'watching', code: null, seats: null, revision: 0 })
  const snap = (await intent('gavel:find', { tier})) ?? (await rest('gavel:find', { tier }))
  if (!snap) {
    store.setOnline({ status: 'error', error: 'Nobody is waiting. Send a code instead?' })
    return null
  }
  await enterRoom(snap)
  return snap
}

/** Open a room and hold it open: the code is what the other chair needs, and it works across a reload. */
export async function host(tier: number): Promise<RemoteSnapshot | null> {
  useGavel.getState().setOnline({ status: 'connecting', error: null, you: 'watching', code: null, seats: null, revision: 0 })
  const snap = (await intent('gavel:create', { tier })) ?? (await rest('gavel:create', { tier }))
  if (snap) await enterRoom(snap)
  else useGavel.getState().setOnline({ status: 'error', error: 'The room would not open.' })
  return snap
}

/** Sit in a friend's chair by code, which is also how a solo player joins the room they were invited to. */
export async function joinByCode(code: string): Promise<RemoteSnapshot | null> {
  const store = useGavel.getState()
  store.setOnline({ status: 'connecting', error: null, code: code.toUpperCase().trim() })
  const snap = await intent('gavel:invite', { code: code.toUpperCase().trim() })
  if (!snap) {
    const fallback = await api.joinDuel(code.toUpperCase().trim()).catch((err) => {
      store.setOnline({ status: 'error', error: (err as api.ServerError).message })
      return null
    })
    if (!fallback) return null
    await enterRoom(fallback)
    return fallback
  }
  await enterRoom(snap)
  return snap
}

/** Take the seat in the socket room too, or the pushes never arrive. */
async function enterRoom(snap: RemoteSnapshot): Promise<void> {
  useGavel.getState().setOnline({ code: snap.code, you: snap.you, seats: snap.seats, status: snap.status === 'live' ? 'live' : 'lobby' })
  const ack = await send('gavel:join', { code: snap.code, id: snap.id })
  if (ack.ok) accept(ack.snapshot)
}

export async function raiseHand(wants = true): Promise<void> {
  const snap = await ask('gavel:ready', { wants })
  if (snap?.status === 'live') useGavel.getState().setScreen('arena')
}

/**
 * Stands up from a chair. The transport stays installed and the socket stays open: leaving a room is not
 * signing out, and a player who queues again in ten seconds should not be waiting on a fresh handshake.
 */
export async function leaveRoom(): Promise<void> {
  const code = useGavel.getState().online.code
  if (code) await send('gavel:leave', { code })
  rememberRoom('')
  useGavel.getState().setOnline({ status: 'off', code: null, you: 'watching', seats: null, revision: 0, error: null })
}

// ---- the port the store pushes buttons through -----------------------------

const port = {
  submit: (argument: BuiltArgument) => {
    void ask('gavel:submit', { argument })
  },
  object: (counterId: string | null, fallacy: FallacyType | null) => {
    void ask('gavel:object', { counterId, fallacy })
  },
  dismiss: () => {
    void ask('gavel:dismiss')
  },
  next: () => {
    void ask('gavel:next')
  },
  draft: (draft: { freeText: string; factIds: string[] }) => {
    void intent('gavel:draft', { draft })
  },
  resign: () => {
    void ask('gavel:resign')
  },
  leave: () => {
    void leaveRoom()
  },
  progress: (action: Record<string, unknown>) => {
    void progress(action)
  },
}

/**
 * Wires the transport to the store. Idempotent, and called from the arena/queue screens rather than at
 * module load: a socket opened by an import would connect on the title screen and hold a token in memory for
 * a session that may never debate.
 */
export function installRemote(): () => void {
  if (!installed) {
    installed = true
    setOnlinePort(port)
    connect()
    for (const event of PUSHES) on(event, accept)
    onStatus((state) => {
      const online = useGavel.getState().online
      if (online.status === 'off') return
      if (state === 'up' && online.code) {
        // Back on the wire: pull the current state rather than replaying what was missed.
        void ask('gavel:state')
      }
      if (state === 'down' && online.status === 'live') {
        useGavel.getState().setOnline({ error: 'Reconnecting — your chair is held for a minute and a half.' })
      }
    })
  }
  return uninstallRemote
}

/**
 * Goes with the token rather than with the room. A port left installed over a signed-out session keeps
 * spending intents against an identity this tab no longer holds.
 */
export function uninstallRemote(): void {
  installed = false
  setOnlinePort(null)
  disconnect()
}
