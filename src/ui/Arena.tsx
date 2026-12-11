import { useGavel } from '../state/store'
import { useMatchEngine } from '../state/useMatchEngine'
import { moodLabel } from '../game/judge/heuristic'
import type { MatchState, SeatId } from '../game/types'
import { Builder } from './hud/Builder'
import { Objection } from './hud/Objection'
import { Briefing, Finished, Interlude, Verdict, Waiting } from './hud/Beats'

export function Arena() {
  useMatchEngine()
  const match = useGavel((s) => s.match)
  const venue = useGavel((s) => s.venue)
  if (!match) return null

  return (
    <div className="screen screen--arena">
      <TopBar state={match} venueName={venue.name} />
      <div className="arena__sides">
        <SeatCard state={match} seat="home" />
        <CrowdMeter state={match} volatility={venue.rules.crowdVolatility} />
        <SeatCard state={match} seat="away" />
      </div>
      <div className="arena__stage">
        {match.phase === 'briefing' ? <Briefing /> : null}
        {match.phase === 'interlude' ? <Interlude /> : null}
        {match.phase === 'verdict' ? <Verdict /> : null}
        {match.phase === 'finished' ? <Finished /> : null}
        {match.phase === 'speech' ? (match.active === 'home' ? <Builder /> : <Waiting />) : null}
        {match.phase === 'reveal' ? (
          <>
            <Delivering state={match} self={match.active === 'home'} />
            {match.active === 'away' ? <Objection state={match} /> : null}
          </>
        ) : null}
      </div>
    </div>
  )
}

function TopBar({ state, venueName }: { state: MatchState; venueName: string }) {
  const voice = useGavel((s) => s.voice)
  const setVoice = useGavel((s) => s.setVoice)
  const forfeit = useGavel((s) => s.forfeit)
  const seconds = Math.ceil(state.clock)
  const urgent = state.phase === 'speech' && seconds <= 8
  return (
    <header className="topbar">
      <div className="topbar__left">
        <span className="topbar__venue">{venueName}</span>
        <span className="topbar__round">
          Round {state.round} of {state.maxRounds}
        </span>
        <span className={`mood mood--${state.mood}`} title="The room's register. Delivery is scored against it and it rotates between rounds.">
          room is {moodLabel(state.mood)}
        </span>
        {state.spotlight ? (
          <span className="spotlight" title="Three won exchanges in a row: the Closing Statement is armed">
            closing armed · {state.spotlight === 'home' ? 'you' : 'opponent'}
          </span>
        ) : null}
      </div>
      <div className={`clock ${urgent ? 'clock--urgent' : ''}`}>
        <strong>{seconds}s</strong>
        <span>{state.phase === 'speech' ? 'to compose' : state.phase === 'reveal' ? 'speaking' : 'floor closed'}</span>
      </div>
      <div className="topbar__right">
        <button
          type="button"
          className={`chip ${!voice.muted ? 'chip--on' : ''}`}
          aria-pressed={!voice.muted}
          title={voice.muted ? 'Unmute the bench and the cast' : 'Mute the room'}
          onClick={() => setVoice({ muted: !voice.muted })}
        >
          {voice.muted ? 'sound off' : 'sound on'}
        </button>
        {state.phase !== 'finished' ? (
          <button type="button" className="btn btn--ghost" onClick={forfeit} title="Concede the match and settle the record">
            Concede
          </button>
        ) : null}
      </div>
    </header>
  )
}

function SeatCard({ state, seat }: { state: MatchState; seat: SeatId }) {
  const c = state[seat]
  const speaking = state.active === seat && (state.phase === 'reveal' || state.phase === 'speech')
  const label = seat === 'home' ? 'You' : c.name
  return (
    <article className={`seat seat--${seat} ${speaking ? 'seat--speaking' : ''}`}>
      <header>
        <strong>{label}</strong>
        <span className={`side side--${c.side}`}>{c.side === 'pro' ? state.motion.sides.pro : state.motion.sides.con}</span>
      </header>
      <div className="seat__bars">
        <div className="gauge" title="Composure. At zero you lose the floor.">
          <span className="gauge__label">nerve</span>
          <span className="gauge__track">
            <span className="gauge__fill" style={{ width: `${c.composure}%` }} />
          </span>
          <span className="gauge__value">{c.composure}</span>
        </div>
        <div className="gauge gauge--ev" title="Evidence entered into the record.">
          <span className="gauge__label">evidence</span>
          <span className="gauge__track">
            <span className="gauge__fill" style={{ width: `${Math.min(100, (c.evidence / Math.max(1, state.home.evidence, state.away.evidence)) * 100)}%` }} />
          </span>
          <span className="gauge__value">{c.evidence}</span>
        </div>
      </div>
      <p className="seat__streak">
        streak {state.streak[seat]} · {c.loadout.factIds.length} facts carried
        {state.usedFacts[seat].length ? ` · ${state.usedFacts[seat].length} entered` : ''}
      </p>
    </article>
  )
}

function CrowdMeter({ state, volatility }: { state: MatchState; volatility: number }) {
  const pct = Math.abs(state.crowd)
  const towardHome = state.crowd >= 0
  return (
    <div className="crowd" title={`The room decides a match at ±100. This venue swings ×${volatility}.`}>
      <span className={`crowd__side ${towardHome ? 'crowd__side--hot' : ''}`}>for you</span>
      <span className="crowd__track">
        <span className="crowd__centre" />
        <span
          className={`crowd__fill ${towardHome ? 'crowd__fill--pro' : 'crowd__fill--con'}`}
          style={{ width: `${pct / 2}%`, [towardHome ? 'right' : 'left']: '50%' }}
        />
      </span>
      <span className={`crowd__side ${towardHome ? '' : 'crowd__side--hot'}`}>against you</span>
      <strong className="crowd__value">{state.crowd > 0 ? `+${state.crowd}` : state.crowd}</strong>
    </div>
  )
}

/** The player's own words, landing in the room one character at a time. */
function Delivering({ state, self }: { state: MatchState; self: boolean }) {
  const spoken = state.pending ? state.pending.text.slice(0, Math.floor(state.revealChars)) : ''
  const cut = state.interrupt
  const words = spoken.split(/\s+/).filter(Boolean).length
  return (
    <div className="deliver">
      <p className="deliver__kicker">{self ? 'You have the floor' : 'Opponent has the floor'}</p>
      <p className="deliver__text">
        {spoken}
        <span className="caret" />
      </p>
      <p className="deliver__meta">
        {words} words spoken · {state.pending ? Math.max(0, state.pending.text.length - spoken.length) : 0} still unsaid
        {cut ? ` · ${cut.label}` : ''}
      </p>
    </div>
  )
}
