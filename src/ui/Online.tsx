/**
 * The online desk: sign in, find a room, and sit down.
 *
 * Nothing here decides anything. It collects a credential, asks the server for a match, and renders the
 * snapshot that comes back — including the six letters a friend types into their own copy of this screen.
 * The invite code is the only shared secret in the protocol, and it grants the away chair and nothing else:
 * the account behind a token is looked up server-side, so a code cannot be used to speak for anyone.
 */
import { useState } from 'react'
import { useGavel } from '../state/store'
import { highestUnlocked } from '../game/content/venues'
import { Panel } from './bits'
import * as api from '../net/api'
import { host, installRemote, joinByCode, leaveRoom, pullAccount, queue, raiseHand, uninstallRemote } from '../net/remote'

export function OnlineDeck() {
  const profile = useGavel((s) => s.profile)
  const online = useGavel((s) => s.online)
  const setOnline = useGavel((s) => s.setOnline)
  const say = useGavel((s) => s.say)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)

  const signedIn = api.signedIn()
  const rank = highestUnlocked(profile.reputation)

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      setOnline({ status: 'error', error: (err as Error).message })
      say((err as Error).message || `${label} failed.`)
    } finally {
      setBusy(false)
    }
  }

  const doSignIn = async () => {
    await api.signIn(username.trim(), password)
    installRemote()
    setPassword('')
    setOnline({ status: 'lobby', error: null })
    say('Signed in. Find a room when you are ready.')
    // Last, so an account this device has never synced gets the last word rather than being talked over.
    await pullAccount()
  }

  if (!signedIn) {
    return (
      <Panel title="Another chair" kicker="Debate a person on the ladder. Sign in with the same account you use for everything else here.">
        <div className="online__form">
          <label>
            <span>Email or username</span>
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" placeholder="you@example.com" />
          </label>
          <label>
            <span>Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              placeholder="••••••••"
              onKeyDown={(e) => e.key === 'Enter' && run('Sign in', doSignIn)}
            />
          </label>
          <button type="button" className="btn btn--major" disabled={busy || !username || !password} onClick={() => run('Sign in', doSignIn)}>
            {busy ? 'Checking…' : 'Sign in'}
          </button>
          <p className="online__note">
            Your password goes to the platform’s own sign-in route and nowhere else; what this tab keeps
            afterwards is a session token, stored apart from your progression so it never rides along in a
            saved profile.
          </p>
        </div>
      </Panel>
    )
  }

  const seated = online.status === 'lobby' || online.status === 'live'

  return (
    <Panel
      title="Another chair"
      kicker={`Ranked to Rank ${rank.tier}: ${rank.name}. Rooms at your rank are matched on reputation, not on who clicked first.`}
      aside={
        <button type="button" className="btn btn--tiny" onClick={() => run('Sign out', async () => { await leaveRoom(); uninstallRemote(); api.signOut(); setOnline({ status: 'off', code: null, you: 'watching', seats: null, revision: 0 }) })}>
          Sign out
        </button>
      }
    >
      {online.error ? <p className="online__error">{online.error}</p> : null}

      {seated && online.code ? (
        <div className="online__room">
          <p className="online__code">
            Room <strong>{online.code}</strong> — hand these letters to whoever is taking the other chair.
          </p>
          <ul className="online__seats">
            {(['home', 'away'] as const).map((seat) => {
              const who = online.seats?.[seat]
              return (
                <li key={seat} className={online.you === seat ? 'is-you' : ''} data-ready={String(!!who?.ready)}>
                  <span>{seat === 'home' ? 'Proposing' : 'Opposing'}</span>
                  <strong>{who?.name || 'an empty chair'}</strong>
                  <em>{who?.ready ? 'ready' : 'waiting'}</em>
                </li>
              )
            })}
          </ul>
          <div className="online__actions">
            <button
              type="button"
              className="btn btn--major"
              disabled={busy || !(online.seats?.home.name && online.seats?.away.name)}
              onClick={() => run('Ready', () => raiseHand(true))}
            >
              {online.status === 'live' ? 'On the floor' : 'Both chairs ready'}
            </button>
            <button type="button" className="btn btn--tiny" disabled={busy} onClick={() => run('Leave', leaveRoom)}>
              Step out
            </button>
          </div>
          <p className="online__note">
            Stepping out is not conceding. The seat, its draft and its clock hold for ninety seconds, and a
            match is only forfeited when nobody is back in the chair.
          </p>
        </div>
      ) : (
        <div className="online__actions">
          <button type="button" className="btn btn--major" disabled={busy} onClick={() => run('Queue', () => queue(rank.tier))}>
            {busy ? 'Finding a room…' : 'Find an opponent'}
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => run('Open a room', () => host(rank.tier))}>
            Open a room and wait
          </button>
          <label className="online__invite">
            <span>Have a code?</span>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, '').slice(0, 6))}
              placeholder="ABC123"
              maxLength={6}
              spellCheck={false}
            />
            <button type="button" className="btn btn--tiny" disabled={busy || code.length !== 6} onClick={() => run('Join', () => joinByCode(code))}>
              Sit down
            </button>
          </label>
        </div>
      )}
    </Panel>
  )
}
