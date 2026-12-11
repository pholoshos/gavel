/**
 * Where the authoritative server lives, and what the browser is allowed to know about it.
 *
 * GAVEL ships its rules to this origin as a vendored bundle (`npm run engine:bundle && npm run engine:vendor`),
 * so the client never decides an outcome: it sends intent and renders the snapshot that comes back. These
 * values are compiled into the bundle and are public by definition — which is exactly why nothing secret
 * belongs here. A provider key in a `VITE_*` variable is readable by everyone who loads the page; the only
 * credential this file ever handles is the player's own session token.
 */

/** Production by default, so a cloned repo plays online without being handed a URL. */
const DEFAULT_ROOT = 'https://chillout-express-api.fly.dev'

export const API_ROOT = String(import.meta.env.VITE_GAVEL_API || DEFAULT_ROOT).replace(/\/+$/, '')

/** The namespace the duel protocol listens on — not the shared default one other apps use. */
export const SOCKET_URL = `${API_ROOT}/gavel`

export const ENDPOINTS = {
  signIn: '/auth/login',
  account: '/gavel/account',
  progress: '/gavel/account/progress',
  match: '/gavel/match',
  join: '/gavel/match/join',
  ready: '/gavel/match/ready',
  action: (ref: string) => `/gavel/match/${encodeURIComponent(ref)}/action`,
  leaderboard: '/gavel/leaderboard',
  results: '/gavel/results',
  engine: '/gavel/engine',
} as const

/**
 * Kept in its own key rather than inside the saved profile: the profile is progression data that travels to
 * the server on every save, and a token must never be part of a payload another player could read.
 */
const TOKEN_KEY = 'gavel.token'

export function readToken(): string {
  try {
    return window.localStorage.getItem(TOKEN_KEY) || ''
  } catch {
    return ''
  }
}

export function writeToken(token: string): void {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token)
    else window.localStorage.removeItem(TOKEN_KEY)
  } catch {
    // Private mode: a session that cannot be stored is still usable until the tab closes.
  }
}
