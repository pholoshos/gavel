import { useState } from 'react'
import { useGavel } from '../state/store'
import { matchesWon, rankLabel, studyCap, titleFor } from '../game/progression/profile'
import { Panel } from './bits'
import { VoiceControls } from './Voice'

export function Title() {
  const profile = useGavel((s) => s.profile)
  const setScreen = useGavel((s) => s.setScreen)
  const wipe = useGavel((s) => s.wipe)
  const [confirmWipe, setConfirmWipe] = useState(false)
  const wins = matchesWon(profile)

  return (
    <div className="screen screen--title">
      <div className="title">
        <p className="title__kicker">Northgate High · Room 14 · today&rsquo;s motion is already written</p>
        <h1 className="title__word">GAVEL</h1>
        <p className="title__sub">
          Study facts. Equip a briefcase. Then hold the floor while someone tries to take it.
          Every speech is read by a bench that scores relevance, evidence and rebuttal — and the
          room decides the rest.
        </p>
        <div className="title__actions">
          <button type="button" className="btn btn--major" onClick={() => setScreen('venues')}>
            Enter the chamber
          </button>
          {profile.history.length ? (
            <button type="button" className="btn" onClick={() => setScreen('results')}>
              Read the record
            </button>
          ) : null}
        </div>

        <div className="title__meta">
          <div>
            <span className="meta__label">Dossier</span>
            <strong>{profile.name}</strong> — {titleFor(profile)}
            <p>
              {rankLabel(profile.clout)} · {profile.clout} clout · {wins} carried
            </p>
          </div>
          <div>
            <span className="meta__label">Voice</span>
            <strong>The Chair speaks every ruling</strong>
            <p>Lines are written in advance and rendered offline, so the bench answers instantly and the same turn always sounds the same.</p>
            <VoiceControls compact />
          </div>
          <div>
            <span className="meta__label">Study Time</span>
            <strong>
              {profile.study} / {studyCap(profile.stats.research)}
            </strong>
            <p>Spent in the library to read cards into your archive. Refills on its own.</p>
          </div>
        </div>

        <p className="title__wipe">
          {confirmWipe ? (
            <>
              This clears the saved dossier on this device.{' '}
              <button type="button" className="btn btn--tiny" onClick={() => { wipe(); setConfirmWipe(false) }}>
                Yes, start over
              </button>{' '}
              <button type="button" className="btn btn--tiny" onClick={() => setConfirmWipe(false)}>
                Keep it
              </button>
            </>
          ) : (
            <button type="button" className="link" onClick={() => setConfirmWipe(true)}>
              Start a new dossier
            </button>
          )}
        </p>
      </div>

      <Panel title="How a match runs" className="panel--howto">
        <ol className="howto">
          <li>
            <strong>Study</strong> — the library turns Study Time and credits into Fact Cards, Fallacy Counters and Rhetorical Styles.
          </li>
          <li>
            <strong>Equip</strong> — the briefcase holds up to eight facts, four counters, two styles. Contradictory facts get caught by the bench.
          </li>
          <li>
            <strong>Debate</strong> — build a sentence from stance, premise, an equipped fact and a tone, or type it. The words are delivered to the room in real time.
          </li>
          <li>
            <strong>Win three ways</strong> — bury them on evidence, bait a fallacy and counter it, or take the crowd to one hundred.
          </li>
          <li>
            <strong>Hold a streak</strong> — three won exchanges arms a Closing Statement: the room dims, the spot finds you, and evidence counts at 1.25×.
          </li>
        </ol>
      </Panel>
    </div>
  )
}
