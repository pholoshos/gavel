import { useGavel } from '../../state/store'
import { counterById } from '../../game/content/cards'
import { detectFallacies } from '../../game/judge/analyze'
import type { MatchState } from '../../game/types'
import { OBJECTION_LINES } from '../../game/content/rhetoric'
import { Rng } from '../../game/rng'

/**
 * The real-time half of the game. The bench has already flagged what it heard in the words
 * delivered so far; whether you spend the interruption is the decision, and a wasted one costs
 * you nerve and the room. Sustained, it halves what they banked and cuts the speech off.
 */
export function Objection({ state }: { state: MatchState }) {
  const venue = useGavel((s) => s.venue)
  const raise = useGavel((s) => s.raiseObjection)
  if (!venue.rules.objections || state.interrupt || !state.pending) return null

  const spoken = state.pending.text.slice(0, Math.floor(state.revealChars))
  const hits = detectFallacies(spoken)
  const blurtCost = Math.round(9 + state.home.stats.composure * 0.1)
  const line = new Rng(`${state.motion.seed}:obj:${state.log.length}`).pick(OBJECTION_LINES)

  return (
    <div className="objection">
      <p className="objection__prompt">
        <strong>{line}</strong>
        <span>{hits.length ? `${hits.length} pattern${hits.length > 1 ? 's' : ''} the bench can already hear` : 'nothing on the record yet — object now and you are guessing'}</span>
      </p>
      <div className="objection__row">
        {state.home.loadout.counterIds.map((id) => {
          const card = counterById(id)
          if (!card) return null
          const hit = hits.find((h) => card.counters.includes(h.type))
          return (
            <button
              key={id}
              type="button"
              className={`counter ${hit ? 'counter--ready' : 'counter--blind'}`}
              onClick={() => raise(id, hit ? hit.type : card.counters[0])}
              title={hit ? `Sustained: ${card.riposte}` : `Overruled unless the bench agrees. Costs ${blurtCost} nerve and the room.`}
            >
              <strong>{card.name}</strong>
              <span>{card.counters.map((c) => c.replace(/-/g, ' ')).join(' · ')}</span>
              {hit ? <em>“{hit.quote}”</em> : <em>no match in {spoken.length} characters</em>}
            </button>
          )
        })}
      </div>
      <p className="objection__foot">
        Sustained, it halves the evidence they bank, takes the rest of their speech away, and pays the
        counter&rsquo;s composure damage. Unfounded, it costs you {blurtCost} nerve and five points of room.
      </p>
    </div>
  )
}
