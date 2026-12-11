import { useGavel } from '../../state/store'
import { detectFallacies } from '../../game/judge/analyze'
import { moodLabel } from '../../game/judge/heuristic'
import { bucketFor } from '../../game/judge'
import type { JudgeFlag } from '../../game/types'
import { Panel } from '../bits'

const FLAG_LABEL: Record<JudgeFlag, string> = {
  'off-topic': 'off the motion',
  'unequipped-fact': 'card not in the briefcase',
  inadmissible: 'evidence below the grade this venue admits',
  'reused-fact': 'card already entered',
  'self-contradiction': 'the briefcase argues with itself',
  fallacy: 'a fallacy on the record',
  countered: 'their fallacy answered',
  interrupted: 'cut short',
  stalling: 'stalling',
  'strong-rebuttal': 'strong rebuttal',
  'crowd-pleaser': 'the room moved',
}

export function Briefing() {
  const match = useGavel((s) => s.match)
  const rival = useGavel((s) => s.rival)
  const venue = useGavel((s) => s.venue)
  const act = useGavel((s) => s.act)
  if (!match) return null
  const pro = match.home.side === 'pro' ? match.home.name : match.away.name
  const con = match.home.side === 'pro' ? match.away.name : match.home.name

  return (
    <Panel className="brief" title={match.motion.title} kicker={`${venue.name} · ${venue.place} · rank ${venue.tier}`}>
      <p className="brief__context">{match.motion.context}</p>
      <p className="brief__twist">{venue.twist}</p>
      <div className="brief__sides">
        <div>
          <span>for</span>
          <strong>{match.motion.sides.pro}</strong>
          <em>{pro}</em>
        </div>
        <div>
          <span>against</span>
          <strong>{match.motion.sides.con}</strong>
          <em>{con}</em>
        </div>
      </div>
      <div className="terms">
        <span>the bench listens for</span>
        {match.motion.keyTerms.map((term) => (
          <b key={term}>{term}</b>
        ))}
      </div>
      <p className="brief__cast">
        Opposite you: <strong>{rival?.name ?? 'an opponent'}</strong>
        {rival ? ` — ${rival.title}` : ''}. They are carrying {match.away.loadout.factIds.length} facts and{' '}
        {match.away.loadout.counterIds.length} counters, and they get the same clock you do.
      </p>
      <footer className="brief__foot">
        <button type="button" className="btn btn--major" onClick={() => act({ type: 'begin' })}>
          Swear in and start
        </button>
        <span className="hint">
          {match.roundOpener === 'home' ? 'You open. The losing side opens the next round.' : 'They open. Answer them.'} The room
          is already {moodLabel(match.mood)}.
        </span>
      </footer>
    </Panel>
  )
}

export function Waiting() {
  const match = useGavel((s) => s.match)
  const rival = useGavel((s) => s.rival)
  if (!match) return null
  const last = match.log[match.log.length - 1]
  return (
    <div className="waiting">
      <p className="waiting__who">{rival?.name ?? 'The opponent'} is composing.</p>
      {last ? (
        <blockquote className="waiting__quote">
          “{last.argument.headline}”
          <cite>
            what they said last time · {last.verdict.evidence} evidence
            {last.verdict.fallacies.length ? ` · ${last.verdict.fallacies.map((f) => f.replace(/-/g, ' ')).join(', ')} on the record` : ''}
          </cite>
        </blockquote>
      ) : (
        <p className="waiting__quote">They opened with the motion. So will you, if you want the points.</p>
      )}
      <p className="waiting__hint">
        {last && last.verdict.fallacies.length
          ? 'Their last turn carries a fallacy. If you have the counter equipped, answering it is the cheapest rebuttal on the scoreboard.'
          : 'Nothing wrong with their last turn yet — attack the mechanism instead, and make them defend it.'}
      </p>
      <span className="waiting__clock">{Math.ceil(match.clock)}s left on their turn</span>
    </div>
  )
}

export function Verdict() {
  const match = useGavel((s) => s.match)
  const dismiss = useGavel((s) => s.dismissVerdict)
  if (!match || match.phase !== 'verdict') return null
  const turn = match.log[match.log.length - 1]
  if (!turn) return null
  const v = turn.verdict
  const seat = turn.argument.seat
  const hits = detectFallacies(turn.argument.text)
  const axis = [
    { key: 'evidence', label: 'entered', value: v.evidence, max: 30 },
    { key: 'validity', label: 'fact validity', value: v.scores.validity, max: 100 },
    { key: 'alignment', label: 'topic alignment', value: v.scores.alignment, max: 100 },
    { key: 'rebuttal', label: 'rebuttal strength', value: v.scores.rebuttal, max: 100 },
    { key: 'delivery', label: 'delivery', value: v.scores.delivery, max: 100 },
  ]

  return (
    <div className={`verdict verdict--${seat}`}>
      <header>
        <p className="verdict__kicker">
          {seat === 'home' ? 'Your turn' : 'Their turn'} · round {turn.round} · {turn.timeUsed}s used
        </p>
        <h3>
          <strong>+{v.evidence}</strong> evidence
          {v.crowdSwing !== 0 ? <span> · room {v.crowdSwing > 0 ? '+' : ''}{v.crowdSwing}</span> : null}
          {v.selfComposure !== 0 ? <span> · nerve {v.selfComposure > 0 ? '+' : ''}{v.selfComposure}</span> : null}
          {v.rivalComposure > 0 ? <span> · they lose {v.rivalComposure}</span> : null}
        </h3>
        <span className="verdict__engine" title="The single thing the bench reacted to, and the line it was told out loud">
          {bucketFor(v.scores, v.flags).replace(/-/g, ' ')}
        </span>
      </header>

      <ul className="axes">
        {axis.map((a) => (
          <li key={a.key}>
            <span>{a.label}</span>
            <span className="axes__track">
              <span className={`axes__fill axes__fill--${a.key}`} style={{ width: `${Math.min(100, (a.value / a.max) * 100)}%` }} />
            </span>
            <b>{a.value}</b>
          </li>
        ))}
      </ul>

      <p className="verdict__comment">“{v.comment}”</p>
      <p className="verdict__coach">{v.coaching}</p>

      {v.notes?.length ? (
        <ul className="notes">
          {v.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}

      {v.flags.length ? (
        <ul className="flags">
          {v.flags.map((flag) => (
            <li key={flag}>{decode(flag)}</li>
          ))}
        </ul>
      ) : null}
      {hits.length ? (
        <ul className="quotes">
          {hits.map((hit) => (
            <li key={`${hit.type}-${hit.quote}`}>
              <b>{hit.label}</b> — “{hit.quote}”
            </li>
          ))}
        </ul>
      ) : null}

      {!match.winner ? (
        <footer>
          <button type="button" className="btn btn--major" onClick={dismiss}>
            {seat === 'home' ? (match.round === 1 ? 'Let them answer' : 'Next round') : 'Take the floor'}
          </button>
        </footer>
      ) : null}
    </div>
  )
}

export function Interlude() {
  const match = useGavel((s) => s.match)
  const next = useGavel((s) => s.nextRound)
  if (!match) return null
  const last = match.log[match.log.length - 1]
  return (
    <div className="interlude">
      <p className="interlude__kicker">The room settles</p>
      <h3>
        Round {match.round} of {match.maxRounds} closed · the crowd is {match.crowd > 0 ? '+' : ''}
        {match.crowd}
      </h3>
      <p>
        {last ? `Last thing said: “${last.argument.headline}”` : ''} The register rotates — next round the room is{' '}
        {moodLabel(match.mood)}, and {match.mood} delivery is what it will reward.
      </p>
      <ul className="ledger">
        <li>
          you · {match.home.evidence} evidence · {match.home.composure} nerve
        </li>
        <li>
          them · {match.away.evidence} evidence · {match.away.composure} nerve
        </li>
      </ul>
      <footer>
        <button type="button" className="btn btn--major" onClick={next}>
          On with it
        </button>
      </footer>
    </div>
  )
}

export function Finished() {
  const match = useGavel((s) => s.match)
  const view = useGavel((s) => s.viewRecord)
  if (!match) return null
  const won = match.winner === 'home'
  return (
    <div className={`finished ${won ? 'finished--won' : ''}`}>
      <p className="finished__kicker">
        {match.winner === null ? 'The bench cannot separate you' : won ? 'The bench finds for you' : 'The bench finds against you'}
      </p>
      <h3>{pathCopy(match)}</h3>
      <p className="finished__score">
        {match.home.evidence} — {match.away.evidence} · crowd {match.crowd > 0 ? '+' : ''}
        {match.crowd}
      </p>
      <button type="button" className="btn btn--major" onClick={view}>
        Read the record
      </button>
    </div>
  )
}

function pathCopy(match: NonNullable<ReturnType<typeof useGavel.getState>['match']>): string {
  switch (match.winPath) {
    case 'composure':
      return match.winner === 'home' ? 'They lost their nerve before they lost the argument.' : 'You ran out of composure on the floor.'
    case 'crowd':
      return 'The room was carried to one side before the counting finished.'
    case 'forfeit':
      return 'Conceded.'
    case 'decision':
      return 'Dead even on the record — the room decides.'
    default:
      return match.winner === 'home' ? 'Carried on evidence.' : 'Out-argued on the record.'
  }
}

function decode(flag: JudgeFlag): string {
  return FLAG_LABEL[flag]
}
