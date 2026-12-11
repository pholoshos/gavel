import { useGavel } from '../../state/store'
import { composeBuilt, composeFreeText } from '../../game/match/compose'
import { speechRate } from '../../game/match/reducer'
import { PREMISE_FRAMES, REBUTTAL_LEADS, leadText } from '../../game/content/rhetoric'
import { factById, styleById } from '../../game/content/cards'
import { detectFallacies, mentionsAny, wordCount } from '../../game/judge/analyze'
import { moodLabel } from '../../game/judge/heuristic'
import { Chip } from '../bits'
import type { Tone } from '../../game/types'

/**
 * The Modular Sentence Builder: Subject (your assigned side) + Premise + Equipped Fact + Tone,
 * with an optional connective line. Free text is the alternative input, not the default, because
 * the builder is what teaches the scoring axes.
 */
export function Builder() {
  const match = useGavel((s) => s.match)
  const draft = useGavel((s) => s.draft)
  const setDraft = useGavel((s) => s.setDraft)
  const send = useGavel((s) => s.sendDraft)
  if (!match) return null

  const side = match.home.side
  const tones = match.home.loadout.styleIds.map((id) => styleById(id)?.tone).filter((t): t is Tone => !!t)
  const used = match.usedFacts.home
  const picked = draft.factIds.slice(0, 2)
  const selection = { stance: side, premiseId: draft.premiseId, factIds: picked, tone: draft.tone }
  const last = [...match.log].reverse().find((t) => t.argument.seat !== 'home')

  const preview =
    draft.mode === 'free'
      ? composeFreeText('home', match.round, draft.freeText || '…', draft.tone, picked)
      : composeBuilt('home', match.round, match.motion, { ...selection, bridge: draft.bridge.trim() || undefined })

  const heard = Math.floor(Math.max(4, match.clock) * speechRate(match))
  const overflow = preview.text.length > heard
  const risky = detectFallacies(preview.text)
  const onTopic = mentionsAny(preview.text, match.motion.keyTerms).length

  const toggleFact = (id: string) => {
    const next = picked.includes(id) ? picked.filter((f) => f !== id) : [...picked, id].slice(0, 2)
    setDraft({ factIds: next })
  }

  const chosenPremise = PREMISE_FRAMES.find((f) => f.id === draft.premiseId)?.label
  const chosenFacts = picked.map((id) => factById(id)?.name).filter((n): n is string => !!n)
  const chosenTone = draft.tone

  const submit = () => send()

  return (
    <div className="builder">
      <div className="builder__head">
        <div>
          <p className="builder__kicker">Subject — you are arguing</p>
          <p className="builder__subject">{side === 'pro' ? match.motion.sides.pro : match.motion.sides.con}</p>
        </div>
        <div className="builder__mode">
          <Chip active={draft.mode === 'builder'} onClick={() => setDraft({ mode: 'builder' })}>
            Sentence builder
          </Chip>
          <Chip active={draft.mode === 'free'} onClick={() => setDraft({ mode: 'free' })}>
            Free text
          </Chip>
        </div>
      </div>

      <div className="builder__body">
        {draft.mode === 'builder' ? (
          <>
            <div className="picker">
              <div className="picker__head">
                <p className="picker__label">Premise — the shape of the claim</p>
                <p className={`picker__chosen ${chosenPremise ? '' : 'picker__chosen--empty'}`}>
                  {chosenPremise ?? 'no premise yet'}
                </p>
              </div>
              <div className="picker__row">
                {PREMISE_FRAMES.map((frame) => (
                  <Chip
                    key={frame.id}
                    active={draft.premiseId === frame.id}
                    onClick={() => setDraft({ premiseId: frame.id })}
                    title={`${frame.hint} — “${frame.text}”`}
                    tone={frame.bestTones.includes(draft.tone) ? 'good' : undefined}
                  >
                    {frame.label}
                  </Chip>
                ))}
              </div>
            </div>

            <div className="picker">
              <div className="picker__head">
                <p className="picker__label">
                  Evidence — two at most, and the bench notices repeats
                </p>
                <p className={`picker__chosen ${chosenFacts.length ? '' : 'picker__chosen--empty'}`}>
                  {chosenFacts.length ? chosenFacts.join(' + ') : 'nothing cited'}
                </p>
              </div>
              <div className="picker__row picker__row--facts">
                {match.home.loadout.factIds.map((id) => {
                  const fact = factById(id)
                  if (!fact) return null
                  const burns = used.includes(id)
                  const fits = mentionsAny(fact.claim, match.motion.keyTerms).length > 0
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`pick ${picked.includes(id) ? 'pick--on' : ''} ${burns ? 'pick--used' : ''}`}
                      aria-pressed={picked.includes(id)}
                      onClick={() => toggleFact(id)}
                      title={fact.claim}
                    >
                      <strong>{fact.name}</strong>
                      <span>{fact.grade}</span>
                      <em>
                        {fits ? 'speaks to this motion' : 'off-vocabulary'}
                        {burns ? ' · already entered' : ''}
                      </em>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="picker">
              <div className="picker__head">
                <p className="picker__label">Tone — you can only deliver what is equipped</p>
                <p className={`picker__chosen ${chosenTone ? '' : 'picker__chosen--empty'}`}>
                  {chosenTone ?? 'no tone yet'}
                </p>
              </div>
              <div className="picker__row">
                {tones.map((tone) => (
                  <Chip key={tone} active={draft.tone === tone} onClick={() => setDraft({ tone })} tone={tone === match.mood ? 'good' : undefined}>
                    {tone}
                    {tone === match.mood ? ' · the room wants this' : ''}
                  </Chip>
                ))}
                {tones.length < 2 ? <span className="hint">Equip a second style to hold two registers.</span> : null}
              </div>
            </div>

            <div className="picker">
              <div className="picker__head">
                <p className="picker__label">Bridge — optional, and where the rebuttal points live</p>
                <p className={`picker__chosen ${draft.bridge.trim() ? '' : 'picker__chosen--empty'}`}>
                  {draft.bridge.trim() ? `${wordCount(draft.bridge)} content words held` : 'optional — left blank'}
                </p>
              </div>
              <input
                className="field"
                value={draft.bridge}
                placeholder={last ? 'Answer their last line in your own words…' : 'Set up what the evidence means…'}
                onChange={(e) => setDraft({ bridge: e.target.value })}
              />
              {last ? (
                <div className="picker__row picker__row--leads">
                  {REBUTTAL_LEADS.map((lead) => (
                    <Chip
                      key={lead.id}
                      active={draft.leadId === lead.id}
                      onClick={() =>
                        setDraft({
                          leadId: draft.leadId === lead.id ? null : lead.id,
                          bridge: draft.leadId === lead.id ? '' : leadText(lead, last.argument.headline),
                        })
                      }
                      title={`${lead.before} "${last.argument.headline}" ${lead.after}`}
                    >
                      {lead.label}
                    </Chip>
                  ))}
                </div>
              ) : null}
            </div>
          </>
        ) : (
          <div className="picker">
            <div className="picker__head">
              <p className="picker__label">Say it yourself — still scored on relevance, evidence and rebuttal</p>
              <p className={`picker__chosen ${chosenFacts.length ? '' : 'picker__chosen--empty'}`}>
                {chosenFacts.length ? chosenFacts.join(' + ') : 'no card cited'}
              </p>
            </div>
            <textarea
              className="field field--tall"
              value={draft.freeText}
              placeholder="40 to 130 words is the window the room rewards. Cite an equipped card by name and the bench can weigh it."
              onChange={(e) => setDraft({ freeText: e.target.value })}
            />
            <div className="picker__row">
              {match.home.loadout.factIds.slice(0, 6).map((id) => {
                const fact = factById(id)
                if (!fact) return null
                return (
                  <Chip key={id} active={picked.includes(id)} onClick={() => toggleFact(id)} title={fact.claim}>
                    cite {fact.name}
                  </Chip>
                )
              })}
            </div>
          </div>
        )}
      </div>

      <div className={`preview ${overflow ? 'preview--tight' : ''}`}>
        <p className="preview__text">{preview.text}</p>
        <p className="preview__meta">
          {wordCount(preview.text)} words · about {Math.ceil(preview.text.length / speechRate(match))}s to deliver ·{' '}
          {onTopic} of {match.motion.keyTerms.length} motion terms
          {risky.length ? ` · the bench will read "${risky[0].quote}" as ${risky[0].label.toLowerCase()}` : ''}
        </p>
        {overflow ? (
          <p className="preview__warn">
            The clock only holds {Math.floor(heard)} characters of this. Submit as written and the last{' '}
            {preview.text.length - heard} characters will not be heard.
          </p>
        ) : null}
      </div>

      <div className="builder__foot">
        <button type="button" className="btn btn--major" onClick={submit}>
          {match.spotlight === 'home' ? 'Deliver the closing' : 'Take the floor'}
        </button>
        {match.spotlight === 'home' ? (
          <span className="hint hint--good">Three exchanges taken: the room dims, the spot finds you, evidence counts at 1.25×.</span>
        ) : (
          <span className="hint">
            Mood is {moodLabel(match.mood)}. Chair policing: {match.notes[1] ?? ''}
          </span>
        )}
      </div>
    </div>
  )
}
