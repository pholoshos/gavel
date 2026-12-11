import { useGavel } from '../state/store'
import { titleFor, studyCap, matchesWon } from '../game/progression/profile'
import { detectFallacies } from '../game/judge/analyze'
import { VENUES, highestUnlocked } from '../game/content/venues'
import { Panel } from './bits'
import { generateMotion } from '../game/content/topics'

export function Results() {
  const profile = useGavel((s) => s.profile)
  const match = useGavel((s) => s.match)
  const settle = useGavel((s) => s.settle)
  const venue = useGavel((s) => s.venue)
  const setScreen = useGavel((s) => s.setScreen)
  const leave = useGavel((s) => s.leaveArena)
  const startMatch = useGavel((s) => s.startMatch)
  const motion = match?.motion ?? generateMotion(venue.tier)

  const won = settle?.result.won ?? false
  const unlockedNow = highestUnlocked(profile.reputation)

  return (
    <div className="screen screen--results">
      <Panel
        title={match ? (won ? 'Carried' : 'Not carried') : 'The record'}
        kicker={match ? `${venue.name} · ${motion.title}` : `${profile.history.length} matches on this device`}
      >
        {match ? (
          <>
            <p className="results__verdict">
              {match.winner === null ? 'The bench could not separate you; the crowd is the record.' : match.winner === 'home' ? 'Found for you.' : 'Found against you.'}{' '}
              <em>{match.home.evidence} — {match.away.evidence} evidence, crowd {match.crowd > 0 ? '+' : ''}{match.crowd}</em>
            </p>
            {settle ? (
              <dl className="payout">
                <div>
                  <dt>Reputation</dt>
                  <dd>+{settle.breakdown.reputation}</dd>
                </div>
                <div>
                  <dt>Credits</dt>
                  <dd>+{settle.breakdown.credits}</dd>
                </div>
                <div>
                  <dt>Clout</dt>
                  <dd>{settle.breakdown.clout > 0 ? '+' : ''}{settle.breakdown.clout}</dd>
                </div>
                <div>
                  <dt>Study Time</dt>
                  <dd>+{settle.breakdown.study} / {studyCap(profile.stats.research)}</dd>
                </div>
                {settle.breakdown.statPoint ? (
                  <div>
                    <dt>Training</dt>
                    <dd>+1 point</dd>
                  </div>
                ) : null}
              </dl>
            ) : null}
            {settle?.promoted ? (
              <p className="results__promo">
                <strong>Rank {settle.promoted.tier} opened: {settle.promoted.name}</strong>
                <span>{settle.promoted.place} — {settle.promoted.twist}</span>
              </p>
            ) : null}
            {unlockedNow.tier > venue.tier ? (
              <p className="results__promo">
                <strong>You are now {titleFor(profile)} ({unlockedNow.name})</strong>
                <span>{matchesWon(profile)} carried on this dossier.</span>
              </p>
            ) : null}
            <TurnLog />
            <footer className="results__foot">
              <button type="button" className="btn btn--major" onClick={() => startMatch(venue.tier)}>
                Argue it again
              </button>
              <button type="button" className="btn" onClick={() => setScreen('library')}>
                Spend what you earned
              </button>
              <button type="button" className="btn btn--ghost" onClick={leave}>
                Back to the venues
              </button>
            </footer>
          </>
        ) : (
          <>
            <TurnLog />
            <div className="record__venues">
              {VENUES.map((v) => (
                <p key={v.id} className={v.tier <= unlockedNow.tier ? 'is-open' : 'is-locked'}>
                  <strong>
                    Rank {v.tier} · {v.name}
                  </strong>
                  <span>{v.tier <= unlockedNow.tier ? v.place : `sealed — ${v.unlockRep} reputation`}</span>
                </p>
              ))}
            </div>
            <footer className="results__foot">
              <button type="button" className="btn btn--major" onClick={() => setScreen('venues')}>
                Take the floor
              </button>
            </footer>
          </>
        )}
      </Panel>
    </div>
  )
}

/** Every turn, what it scored, and the exact words the bench struck. */
function TurnLog() {
  const match = useGavel((s) => s.match)
  if (!match || !match.log.length) return null
  return (
    <ol className="log">
      {match.log.map((turn, i) => {
        const hits = detectFallacies(turn.argument.text)
        return (
          <li key={turn.argument.id ?? i} className={`log__row log__row--${turn.argument.seat}`}>
            <header>
              <span className="log__seat">{turn.argument.seat === 'home' ? 'you' : turn.argument.seat === 'away' ? 'them' : ''}</span>
              <span className="log__intent">{turn.argument.intent} · round {turn.round}</span>
              <b>+{turn.verdict.evidence}</b>
            </header>
            <p className="log__head">“{turn.argument.headline}”</p>
            <p className="log__axes">
              validity {turn.verdict.scores.validity} · alignment {turn.verdict.scores.alignment} · rebuttal{' '}
              {turn.verdict.scores.rebuttal} · delivery {turn.verdict.scores.delivery}
            </p>
            {hits.length ? (
              <p className="log__flags">
                {hits.map((h) => (
                  <span key={`${h.type}-${h.quote}`}>
                    {h.label}: “{h.quote}”{' '}
                  </span>
                ))}
              </p>
            ) : null}
            {turn.verdict.flags.includes('interrupted') ? <p className="log__cut">cut short</p> : null}
          </li>
        )
      })}
    </ol>
  )
}
