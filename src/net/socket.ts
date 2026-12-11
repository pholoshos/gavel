/**
 * The realtime half of the duel protocol, on the server's `/gavel` namespace.
 *
 * Intent goes out, a snapshot comes back — twice, once as the ack to the message and once as a push when the
 * room moved for the other chair. Both paths land in the same reducer-shaped handler in ./remote.ts, which
 * keeps the newest revision, so a client that was backgrounded through a turn cannot end up rendering an
 * older state than the one it already had.
 *
 * The token travels in `auth.token` at handshake. The server verifies the same JWT the REST routes do and
 * derives the player's id from it, which is why no message in this file carries a user id: the chair you
 * hold is a fact about your credential, not a field you type.
 */
import { io, type Socket } from 'socket.io-client'
import { SOCKET_URL } from './config'
import { readToken } from './config'
import type { RemoteSnapshot } from './api'

export type Intent =
  | 'gavel:create'
  | 'gavel:find'
  | 'gavel:invite'
  | 'gavel:join'
  | 'gavel:ready'
  | 'gavel:submit'
  | 'gavel:object'
  | 'gavel:dismiss'
  | 'gavel:next'
  | 'gavel:draft'
  | 'gavel:resign'
  | 'gavel:state'
  | 'gavel:leave'

export interface Ack {
  ok: boolean
  error?: string
  snapshot?: RemoteSnapshot
  left?: boolean
}

/** Pushes the server starts on its own: the clock expiring, the bench ruling, an opponent arriving. */
export const PUSHES = ['gavel:lobby', 'gavel:start', 'gavel:state', 'gavel:ended'] as const

let socket: Socket | null = null
let tokenSeen = ''

export function connect(): Socket | null {
  const token = readToken()
  if (!token) return null
  if (socket && token === tokenSeen) return socket

  if (socket) socket.disconnect()
  tokenSeen = token
  socket = io(SOCKET_URL, {
    auth: { token },
    // A debate is turn-based over seconds, not a fast-twitch stream: long polling only until the socket
    // upgrades keeps a captive-portal network from looking like a dead server.
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 700,
    reconnectionDelayMax: 8000,
    timeout: 9000,
  })
  return socket
}

export function disconnect(): void {
  socket?.removeAllListeners()
  socket?.disconnect()
  socket = null
  tokenSeen = ''
}

export const connected = () => !!socket?.connected

export function on(event: string, fn: (snapshot: RemoteSnapshot) => void): () => void {
  const s = connect()
  if (!s) return () => {}
  s.on(event, fn)
  return () => s.off(event, fn)
}

export function onStatus(fn: (state: 'up' | 'down') => void): () => void {
  const s = connect()
  if (!s) {
    fn('down')
    return () => {}
  }
  const up = () => fn('up')
  const down = () => fn('down')
  s.on('connect', up)
  s.on('disconnect', down)
  if (s.connected) fn('up')
  return () => {
    s.off('connect', up)
    s.off('disconnect', down)
  }
}

/**
 * Sends an intent and waits for the server's own view. A refusal arrives as a resolved `{ok:false}` rather
 * than a rejection, because every caller already has an error path: the banner at the bottom of the arena.
 */
export function send(intent: Intent, payload: Record<string, unknown> = {}, timeoutMs = 12000): Promise<Ack> {
  const s = connect()
  if (!s || !s.connected) return Promise.resolve({ ok: false, error: 'The courthouse is unreachable.' })
  return new Promise((resolve) => {
    let settled = false
    const done = (ack: Ack) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(ack)
    }
    // No ack is a lost message, not a slow one. Without this the player sits staring at a chair that the
    // server already gave them, and the only way out is a reload.
    const timer = setTimeout(() => done({ ok: false, error: 'No answer from the room. Try again.' }), timeoutMs)
    try {
      s.emit(intent, payload, (ack: Ack) => done(ack && typeof ack === 'object' ? ack : { ok: false, error: 'The room answered oddly.' }))
    } catch (err) {
      done({ ok: false, error: (err as Error).message })
    }
  })
}
