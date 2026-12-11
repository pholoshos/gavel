import type { ReactNode } from 'react'
import type { AnyCard, EvidenceGrade, Tone } from '../game/types'
import type { Venue } from '../game/content/venues'

export function Panel({
  title,
  kicker,
  aside,
  children,
  className = '',
}: {
  title?: string
  kicker?: string
  aside?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`panel ${className}`}>
      {(title || aside) && (
        <header className="panel__head">
          <div>
            {kicker ? <p className="panel__kicker">{kicker}</p> : null}
            {title ? <h2 className="panel__title">{title}</h2> : null}
          </div>
          {aside ? <div className="panel__aside">{aside}</div> : null}
        </header>
      )}
      {children}
    </section>
  )
}

export function Chip({
  children,
  onClick,
  active,
  disabled = false,
  tone,
  title,
}: {
  children: ReactNode
  onClick?: () => void
  /** Passing it at all marks the chip as one that holds a choice, which is what the pressed state reports. */
  active?: boolean
  disabled?: boolean
  tone?: 'good' | 'bad' | 'warn'
  title?: string
}) {
  return (
    <button
      type="button"
      className={`chip ${active ? 'chip--on' : ''} ${tone ? `chip--${tone}` : ''}`}
      aria-pressed={active}
      onClick={onClick}
      disabled={disabled}
      title={title}
    >
      {children}
    </button>
  )
}

export function Bar({ value, max = 100, label, hint, kind = 'plain' }: { value: number; max?: number; label?: string; hint?: string; kind?: string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100))
  return (
    <div className="bar" title={hint}>
      {label ? <span className="bar__label">{label}</span> : null}
      <span className="bar__track">
        <span className={`bar__fill bar__fill--${kind}`} style={{ width: `${pct}%` }} />
      </span>
      <span className="bar__value">{Math.round(value)}</span>
    </div>
  )
}

const GRADE_NOTE: Record<EvidenceGrade, string> = {
  anecdote: 'anecdote — worth little where evidence is policed',
  survey: 'survey — counted, small sample',
  study: 'study — hard evidence',
  statute: 'statute — law on the books',
  consensus: 'consensus — the field agrees',
}

export function GradePill({ grade }: { grade: EvidenceGrade }) {
  return (
    <span className={`grade grade--${grade}`} title={GRADE_NOTE[grade]}>
      {grade}
    </span>
  )
}

export function TonePill({ tone }: { tone: Tone }) {
  return <span className={`tone tone--${tone}`}>{tone}</span>
}

/** The card face used identically in the library, the briefcase and the match log. */
export function CardFace({
  card,
  footer,
  state,
  note,
  onClick,
}: {
  card: AnyCard
  footer?: ReactNode
  state?: 'equipped' | 'used' | 'locked' | 'owned'
  note?: string
  onClick?: () => void
}) {
  const fact = card.kind === 'fact' ? card : null
  const counter = card.kind === 'counter' ? card : null
  const style = card.kind === 'style' ? card : null
  return (
    <article className={`card card--${card.kind} ${state === 'equipped' ? 'card--on' : ''} ${state === 'locked' ? 'card--locked' : ''}`}>
      <header className="card__head">
        <h3>{card.name}</h3>
        {fact ? <GradePill grade={fact.grade} /> : null}
        {style ? <TonePill tone={style.tone} /> : null}
        {counter ? <span className="card__power" title="Composure damage when the counter lands">◈{counter.power}</span> : null}
      </header>
      <p className="card__blurb">{card.blurb}</p>
      {fact ? <p className="card__claim">“{fact.claim}”</p> : null}
      {counter ? <p className="card__claim riposte">“{counter.riposte}”</p> : null}
      {style ? <p className="card__claim">“{style.signature}”</p> : null}
      <ul className="card__meta">
        {fact ? <li>source · {fact.source}</li> : null}
        {counter ? <li>answers · {counter.counters.map((c) => c.replace(/-/g, ' ')).join(', ')}</li> : null}
        {card.domains.length ? <li>beats · {card.domains.slice(0, 3).join(', ')}</li> : null}
        {fact?.terms.length ? <li>terms · {fact.terms.slice(0, 5).join(', ')}</li> : null}
        {style ? <li>mods · {Object.entries(style.modifiers).map(([k, v]) => `${k} ×${v}`).join('  ')}</li> : null}
        <li>rank {card.tier}</li>
      </ul>
      {note ? <p className="card__note">{note}</p> : null}
      {footer ? <footer className="card__foot">{footer}</footer> : null}
      {onClick ? (
        <button type="button" className="card__hit" onClick={onClick} aria-label={`Inspect ${card.name}`} />
      ) : null}
    </article>
  )
}

export function VenueRules({ venue }: { venue: Venue }) {
  const r = venue.rules
  return (
    <ul className="rules">
      <li>{r.turnSeconds}s a turn · {r.rounds} rounds a side</li>
      <li>crowd swings ×{r.crowdWeight} · data ×{r.dataWeight}</li>
      <li>{r.minGrade ? `evidence below ${r.minGrade} is discounted` : 'any grade of evidence allowed'}</li>
      <li>{r.objections ? 'points of order are live' : 'no formal objections'}{r.chairInterrupts ? ' · the chair cuts drift' : ''}</li>
      <li>won by: {r.winPaths.join(' · ')}</li>
    </ul>
  )
}

export function Money({ credits, study }: { credits: number; study?: number }) {
  return (
    <span className="money">
      <span title="Credits earned from argued matches">{credits} cr</span>
      {study !== undefined ? <span title="Study Time accrues in real time and Research Speed speeds it up">{study} st</span> : null}
    </span>
  )
}
