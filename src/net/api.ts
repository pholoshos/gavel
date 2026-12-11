/**
 * The REST half of the online protocol.
 *
 * Every call is a request to be *considered*: the server answers with the snapshot it settled on, and that
 * snapshot — never the local reducer's opinion — is what the store keeps. `identity` is the token, and the
 * token is the only thing that decides which chair a player sits in; nothing here accepts a user id.
 *
 * The socket layer (./socket.ts) sends the same intents with lower latency. This module exists for the two
 * cases a socket cannot cover: signing in and queueing before a room exists, and a match still being
 * playable from a tab that cannot hold a websocket.
 */
import { API_ROOT, ENDPOINTS, readToken, writeToken } from './config'
import type { MatchResult, MatchState } from '../game/types'
import type { Profile } from '../game/progression/profile'

export interface LobbySeat {
  name: string | null
  ready: boolean
}

/** What the server hands one chair: the whole match state, plus that chair's own extras. */
export interface RemoteSnapshot {
  id: string
  code: string
  status: 'lobby' | 'live' | 'finished' | 'abandoned'
  tier: number
  revision: number
  deadlineAt: string | null
  seats: { home: LobbySeat; away: LobbySeat }
  motion: MatchState['motion'] | null
  state: MatchState | null
  summary: Record<string, unknown> | null
  winner: 'home' | 'away' | null
  closedReason: string | null
  startedAt?: string
  endedAt?: string
  you: 'home' | 'away' | 'watching'
  payout: Payout | null
}

export interface Payout {
  won: boolean
  breakdown: { reputation: number; credits: number; clout: number; study: number; statPoint: boolean }
  promoted: { tier: number; name: string } | null
  /** The settled account, addressed to this chair and nobody else — the only way progression moves online. */
  profile: Profile
  /** What the match counted as, from the server's own settle: no client-side reconstruction needed. */
  result: MatchResult
}

export interface RemoteAccount {
  profile: Profile
  study: number
  venue: { tier: number; name: string; rules: Record<string, unknown> }
  briefcase: { ok: boolean; problems: string[] }
  limits: Record<string, number>
  savedAt: string
}

export class ServerError extends Error {
  status: number
  /**
   * A refusal often carries the state that caused it — the profile whose credits ran out — which is the
   * difference between a button that silently did nothing and a desk that shows the true balance.
   */
  body: unknown
  constructor(message: string, status: number, body: unknown = null) {
    super(message)
    this.name = 'ServerError'
    this.status = status
    this.body = body
  }
}

/** A refusal the player can act on, phrased by the server rather than guessed at here. */
function messageOf(body: unknown, fallback: string): string {
  const raw = (body && typeof body === 'object' ? (body as Record<string, unknown>).error : null) ?? body
  if (typeof raw === 'string' && raw.trim()) return raw.slice(0, 240)
  if (raw && typeof raw === 'object') {
    const inner = (raw as Record<string, unknown>).message
    if (typeof inner === 'string' && inner.trim()) return inner.slice(0, 240)
  }
  return fallback
}

async function call<T>(path: string, init: RequestInit = {}, auth = true): Promise<T> {
  const headers: Record<string, string> = { 'content-type': 'application/json', ...(init.headers as Record<string, string>) }
  const token = auth ? readToken() : ''
  if (auth && !token) throw new ServerError('Sign in to debate.', 401)
  if (token) headers.authorization = `Bearer ${token}`

  let res: Response
  try {
    res = await fetch(`${API_ROOT}${path}`, { ...init, headers, credentials: 'omit' })
  } catch {
    throw new ServerError('The courthouse is unreachable. Check your connection.', 0)
  }

  const body = await res.json().catch(() => null)
  if (!res.ok) throw new ServerError(messageOf(body, `Request failed (${res.status}).`), res.status, body)
  return body as T
}

// ---- identity --------------------------------------------------------------

export async function signIn(username: string, password: string): Promise<string> {
  const body = await call<{ token?: string }>('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }, false)
  if (!body?.token) throw new ServerError('That sign-in did not return a session.', 401)
  writeToken(body.token)
  return body.token
}

export function signOut(): void {
  writeToken('')
}

export const signedIn = () => !!readToken()

/** Set once from the app's own session store, so a token obtained elsewhere still works here. */
export function adoptToken(token: string): void {
  writeToken(token)
}

// ---- account ---------------------------------------------------------------

export const fetchAccount = () => call<{ data: RemoteAccount }>(ENDPOINTS.account).then((r) => r.data)

/** There is no route that accepts a whole profile: a browser sends intent, never a balance. */
export const sendProgress = (action: Record<string, unknown>) =>
  call<{ success: boolean; ok?: boolean; message?: string; profile?: Profile; venue?: { tier: number; name: string } }>(
    ENDPOINTS.progress,
    { method: 'POST', body: JSON.stringify({ action }) },
  )

// ---- matches ---------------------------------------------------------------

export const createDuel = (tier: number) =>
  call<{ match: RemoteSnapshot }>(ENDPOINTS.match, { method: 'POST', body: JSON.stringify({ mode: 'create', tier }) }).then((r) => r.match)

export const quickDuel = (tier: number) =>
  call<{ match: RemoteSnapshot }>(ENDPOINTS.match, { method: 'POST', body: JSON.stringify({ mode: 'find', tier }) }).then((r) => r.match)

export const joinDuel = (code: string) =>
  call<{ match: RemoteSnapshot }>(ENDPOINTS.join, { method: 'POST', body: JSON.stringify({ code }) }).then((r) => r.match)

export const readyDuel = (ref: string, wants = true) =>
  call<{ match: RemoteSnapshot }>(ENDPOINTS.ready, { method: 'POST', body: JSON.stringify({ id: ref, wants }) }).then((r) => r.match)

export const fetchMatch = (ref: string) => call<{ match: RemoteSnapshot }>(`${ENDPOINTS.match}/${encodeURIComponent(ref)}`).then((r) => r.match)

export const listMatches = () => call<{ matches: RemoteSnapshot[] }>(ENDPOINTS.match).then((r) => r.matches)

/** The HTTP twin of the socket's `gavel:submit` and friends — same authorisation, same engine call. */
export const sendAction = (ref: string, action: Record<string, unknown>) =>
  call<{ match: RemoteSnapshot }>(ENDPOINTS.action(ref), { method: 'POST', body: JSON.stringify(action) }).then((r) => r.match)

// ---- public boards ---------------------------------------------------------

export interface BoardRow {
  name: string
  reputation: number
  clout: number
  tier: number
  matches: number
  wins: number
}

export interface ResultRow {
  code: string
  tier: number
  home: string | null
  away: string | null
  winner: 'home' | 'away' | null
  path: string | null
  crowd: number
  rounds: number
  endedAt: string
}

export const leaderboard = (limit = 20) => call<{ players: BoardRow[] }>(`${ENDPOINTS.leaderboard}?limit=${limit}`, {}, false).then((r) => r.players)

export const recentResults = (limit = 10) => call<{ matches: ResultRow[] }>(`${ENDPOINTS.results}?limit=${limit}`, {}, false).then((r) => r.matches)

/** Which rules this instance is deciding with — worth surfacing when a build and a client disagree. */
export const engineVersion = () => call<{ engine: string | null }>(ENDPOINTS.engine, {}, false).then((r) => r.engine)
