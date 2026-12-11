import { useMemo, useState } from 'react'
import { useGavel } from '../state/store'
import { ALL_CARDS, factById } from '../game/content/cards'
import { cardUnlockCost, canUnlock, studyCap } from '../game/progression/profile'
import { highestUnlocked } from '../game/content/venues'
import { CardFace, Chip, Panel } from './bits'
import type { CardKind } from '../game/types'

const KINDS: { id: CardKind | 'all'; label: string }[] = [
  { id: 'all', label: 'Everything' },
  { id: 'fact', label: 'Facts' },
  { id: 'counter', label: 'Counters' },
  { id: 'style', label: 'Styles' },
]

export function Library() {
  const profile = useGavel((s) => s.profile)
  const study = useGavel((s) => s.study)
  const unlock = useGavel((s) => s.unlock)
  const equip = useGavel((s) => s.equip)
  const [kind, setKind] = useState<CardKind | 'all'>('all')
  const [hideLocked, setHideLocked] = useState(false)

  const rank = highestUnlocked(profile.reputation).tier
  const cards = useMemo(
    () =>
      ALL_CARDS.filter((c) => (kind === 'all' || c.kind === kind) && (!hideLocked || profile.unlockedCards.includes(c.id)))
        .sort((a, b) => a.tier - b.tier || a.cost - b.cost),
    [kind, hideLocked, profile.unlockedCards],
  )

  const conflicts = useMemo(() => {
    const out: string[] = []
    for (const id of profile.loadout.factIds) {
      const fact = factById(id)
      fact?.contradicts?.forEach((other) => {
        if (profile.loadout.factIds.includes(other) && other > id) {
          out.push(`${fact.name} contradicts ${factById(other)?.name ?? other}`)
        }
      })
    }
    return out
  }, [profile.loadout.factIds])

  return (
    <div className="library">
      <Panel
        title="Archive"
        kicker={`${profile.unlockedCards.length} cards read · Study Time ${Math.min(study, studyCap(profile.stats.research))}/${studyCap(profile.stats.research)}`}
        aside={
          <div className="library__filters">
            {KINDS.map((k) => (
              <Chip key={k.id} active={kind === k.id} onClick={() => setKind(k.id)}>
                {k.label}
              </Chip>
            ))}
            <Chip active={hideLocked} onClick={() => setHideLocked((v) => !v)}>
              Owned only
            </Chip>
          </div>
        }
      >
        <p className="prose prose--small">
          Cards are evidence archetypes, not a fixed newspaper: a Fact Card carries the domain and
          vocabulary that makes it read as on-topic, so the same briefcase stays legal against the
          ~40 motions this rank rotates. Research Speed discounts the Study Time, and every card you
          study can be equipped, unequipped, or left in the archive.
        </p>
        {conflicts.length ? <p className="warn">{conflicts.join(' · ')} — the bench will flag it.</p> : null}
        <div className="grid">
          {cards.map((card) => {
            const owned = profile.unlockedCards.includes(card.id)
            const equipped =
              card.kind === 'fact'
                ? profile.loadout.factIds.includes(card.id)
                : card.kind === 'counter'
                  ? profile.loadout.counterIds.includes(card.id)
                  : profile.loadout.styleIds.includes(card.id)
            const gate = card.tier > rank
            const attempt = owned ? null : canUnlock(profile, card.id)
            const cost = cardUnlockCost(profile, card.id)
            return (
              <CardFace
                key={card.id}
                card={card}
                state={!owned ? (gate ? 'locked' : 'owned') : equipped ? 'equipped' : 'owned'}
                note={gate ? `Sealed until rank ${card.tier}.` : undefined}
                footer={
                  <>
                    {!owned ? (
                      <button
                        type="button"
                        className="btn btn--tiny"
                        disabled={!attempt?.ok}
                        onClick={() => unlock(card.id)}
                        title={attempt?.ok ? 'Read it into the archive' : attempt?.reason}
                      >
                        Study · {cost.credits}cr {cost.study}st
                      </button>
                    ) : (
                      <button type="button" className={`btn btn--tiny ${equipped ? 'btn--on' : ''}`} aria-pressed={equipped} onClick={() => equip(card.id)}>
                        {equipped ? 'Unpack' : 'Carry'}
                      </button>
                    )}
                  </>
                }
              />
            )
          })}
        </div>
      </Panel>
    </div>
  )
}
