import { useGavel, BRIEFCASE_LIMITS } from '../state/store'
import { COUNTERS, counterById, factById, styleById } from '../game/content/cards'
import { validateLoadout } from '../game/match/ai'
import { generateMotion } from '../game/content/topics'
import { highestUnlocked } from '../game/content/venues'
import { mentionsAny } from '../game/judge/analyze'
import { EVIDENCE_RANK, type EvidenceGrade } from '../game/types'
import { CardFace, Panel } from './bits'

export function Briefcase() {
  const profile = useGavel((s) => s.profile)
  const equip = useGavel((s) => s.equip)
  const setScreen = useGavel((s) => s.setScreen)
  const loadout = profile.loadout
  const check = validateLoadout(loadout)
  const motion = generateMotion(highestUnlocked(profile.reputation).tier)

  const facts = loadout.factIds.map((id) => factById(id)).filter((c): c is NonNullable<typeof c> => !!c)
  const counters = loadout.counterIds.map((id) => counterById(id)).filter((c): c is NonNullable<typeof c> => !!c)
  const styles = loadout.styleIds.map((id) => styleById(id)).filter((c): c is NonNullable<typeof c> => !!c)

  const covered = new Set(counters.flatMap((c) => c.counters))
  const holes = COUNTERS.filter((c) => !covered.has(c.counters[0]))
  const speaking = facts.filter((f) => mentionsAny(`${f.claim} ${f.terms.join(' ')}`, motion.keyTerms).length > 0)
  const bestGrade: EvidenceGrade = facts.reduce<EvidenceGrade>((top, f) => (EVIDENCE_RANK[f.grade] > EVIDENCE_RANK[top] ? f.grade : top), 'anecdote')
  const usable = facts.filter((f) => EVIDENCE_RANK[f.grade] >= EVIDENCE_RANK['study']).length

  return (
    <div className="briefcase">
      <Panel
        title="Carried"
        kicker={`${facts.length}/${BRIEFCASE_LIMITS.facts} facts · ${counters.length}/${BRIEFCASE_LIMITS.counters} counters · ${styles.length}/${BRIEFCASE_LIMITS.styles} styles`}
        aside={
          <button type="button" className="btn btn--tiny" onClick={() => setScreen('library')}>
            Study more
          </button>
        }
      >
        <div className={`legal ${check.ok ? 'legal--ok' : 'legal--bad'}`}>
          <strong>{check.ok ? 'The briefcase is legal.' : 'The bench will not accept this.'}</strong>
          {check.problems.map((problem) => (
            <p key={problem}>{problem}</p>
          ))}
        </div>
        <dl className="readout">
          <div>
            <dt>Best grade carried</dt>
            <dd>{bestGrade}</dd>
          </div>
          <div>
            <dt>Study-grade or better</dt>
            <dd>
              {usable} card{usable === 1 ? '' : 's'}
            </dd>
          </div>
          <div>
            <dt>Answers today&rsquo;s motion</dt>
            <dd>
              {speaking.length} of {facts.length}
            </dd>
          </div>
          <div>
            <dt>Fallacies left unanswered</dt>
            <dd>{holes.length ? holes.map((c) => c.counters[0].replace(/-/g, ' ')).join(', ') : 'none'}</dd>
          </div>
        </dl>
        <p className="prose prose--small">
          Eight facts is the cap and a turn cites two, so a five-round chamber needs six fresh cards minimum
          before repetition starts reading as a thin file. Counters are cheap insurance: an equipped counter
          that matches a fallacy in their last speech is worth +34 rebuttal and real composure damage, and it
          is the only way the bait-and-counter path pays.
        </p>
      </Panel>

      <div className="briefcase__cols">
        <Panel title="Facts">
          <div className="grid grid--tight">
            {facts.map((card) => (
              <CardFace
                key={card.id}
                card={card}
                state="equipped"
                footer={
                  <button type="button" className="btn btn--tiny" onClick={() => equip(card.id)}>
                    Unpack
                  </button>
                }
              />
            ))}
          </div>
        </Panel>
        <Panel title="Counters">
          <div className="grid grid--tight">
            {counters.map((card) => (
              <CardFace
                key={card.id}
                card={card}
                state="equipped"
                footer={
                  <button type="button" className="btn btn--tiny" onClick={() => equip(card.id)}>
                    Unpack
                  </button>
                }
              />
            ))}
          </div>
        </Panel>
        <Panel title="Styles">
          <div className="grid grid--tight">
            {styles.map((card) => (
              <CardFace
                key={card.id}
                card={card}
                state="equipped"
                footer={
                  <button type="button" className="btn btn--tiny" onClick={() => equip(card.id)}>
                    Unpack
                  </button>
                }
              />
            ))}
          </div>
        </Panel>
      </div>
    </div>
  )
}
