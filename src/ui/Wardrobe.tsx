import { useGavel } from '../state/store'
import { SLOTS, avatarItem, itemsForSlot, type AvatarSlot } from '../game/content/avatars'
import { useManifestState } from '../three/assets/manifest'
import { highestUnlocked } from '../game/content/venues'
import { Chip, Panel } from './bits'

const SLOT_LABEL: Record<AvatarSlot, string> = {
  suit: 'Jacket',
  accent: 'Tie / scarf',
  glasses: 'Frames',
  briefcase: 'Case',
}

/** Display names for the rigged bodies that actually shipped in the manifest. */
const BODY_LABEL: Record<string, string> = {
  'student-a': 'School blazer',
  'student-b': 'Blazer, sleeves up',
  'student-c': 'Track jacket',
  'opponent-casual': 'Off the record',
  'speaker-casual': 'Community two-piece',
  'speaker-casual-2': 'Shirt, no tie',
  'speaker-suitable': 'Court suit',
  'speaker-suitable-f': 'Court suit, cut A',
  'audience-a': 'Neighbour',
  'audience-b': 'Resident',
  'audience-c': 'Local reporter',
  clerk: 'Registrar',
  judge: 'The bench',
  bailiff: 'Officer of the court',
}

export function Wardrobe() {
  const profile = useGavel((s) => s.profile)
  const wear = useGavel((s) => s.wear)
  const setBody = useGavel((s) => s.setBody)
  const buy = useGavel((s) => s.buy)
  const credits = profile.credits
  const { status, manifest } = useManifestState()
  const rank = highestUnlocked(profile.reputation).tier
  const bodies = manifest.characters.filter((c) => c.id in BODY_LABEL)

  return (
    <div className="wardrobe">
      <Panel title="Fit" kicker={`${credits} credits to spend`}>
        <p className="prose prose--small">
          Gear is not cosmetic: each piece carries a small stat perk, and the perk is folded into the
          numbers a match actually runs on. The figure standing at the podium behind this panel is wearing
          everything currently equipped.
        </p>
        {SLOTS.map((slot) => (
          <div className="rail" key={slot}>
            <h3 className="rail__label">{SLOT_LABEL[slot]}</h3>
            <div className="rail__items">
              {itemsForSlot(slot).map((item) => {
                const owned = profile.ownedAvatar.includes(item.id)
                const worn = profile.avatar[`${slot}Id`] === item.id
                const gated = item.tier > rank
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`swatch ${worn ? 'swatch--on' : ''}`}
                    aria-pressed={worn}
                    onClick={() => (owned ? wear(slot, item.id) : buy(item.id))}
                    disabled={!owned && (gated || credits < item.price)}
                    title={gated ? `Rank ${item.tier} gear` : item.blurb}
                  >
                    <span className="swatch__chip" style={{ background: item.colors.trim ?? item.colors.body }} />
                    <span className="swatch__name">{item.name}</span>
                    <span className="swatch__price">
                      {owned ? (worn ? 'worn' : 'owned') : gated ? `rank ${item.tier}` : `${item.price} cr`}
                      {item.perk ? <em> +{item.perk.amount} {item.perk.stat}</em> : null}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </Panel>

      <Panel title="Build" kicker={status === 'ready' ? `${bodies.length} rigged bodies available` : 'reading the body manifest…'}>
        <p className="prose prose--small">
          The Kenney set is rigged and skinned, and the game maps speak, point, nod, boo, take-notes, sit,
          rattle and celebrate onto whichever clips each body ships. An id that is not on disk renders as the
          block figure instead of an empty chair.
        </p>
        <div className="bodies">
          {(status === 'ready' ? bodies : Object.keys(BODY_LABEL).map((id) => ({ id }))).map((body) => (
            <Chip
              key={body.id}
              active={profile.avatar.bodyId === body.id}
              onClick={() => setBody(body.id)}
              title={avatarItem(profile.avatar.bodyId)?.blurb}
            >
              {BODY_LABEL[body.id] ?? body.id}
            </Chip>
          ))}
        </div>
      </Panel>
    </div>
  )
}
