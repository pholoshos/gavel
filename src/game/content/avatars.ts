import type { AvatarConfig, Stats } from '../types'

export type AvatarSlot = 'suit' | 'accent' | 'glasses' | 'briefcase'

export interface AvatarItem {
  id: string
  name: string
  slot: AvatarSlot
  tier: number
  price: number
  /** Hex values the procedural avatar builder and the GLTF material tint both read. */
  colors: { body: string; trim?: string }
  /** Cosmetic gear carries at most ±1, so the real stat track stays the progression spine. */
  perk?: { stat: keyof Stats; amount: number }
  blurb: string
}

export const AVATAR_ITEMS: AvatarItem[] = [
  { id: 'suit-hoodie', name: 'Oversized Hoodie', slot: 'suit', tier: 1, price: 0, colors: { body: '#4a5568', trim: '#e2e8f0' }, blurb: 'Comfortable. Legally, it is a choice.' },
  { id: 'suit-school', name: 'Blazer, Hand-Me-Down', slot: 'suit', tier: 1, price: 60, colors: { body: '#2f3f5c', trim: '#c8d3e6' }, perk: { stat: 'charisma', amount: 1 }, blurb: 'Sleeves one size too long. It reads as conviction.' },
  { id: 'suit-organizer', name: 'Canvas Volunteer Jacket', slot: 'suit', tier: 2, price: 180, colors: { body: '#2f6b57', trim: '#f0e6c8' }, perk: { stat: 'composure', amount: 1 }, blurb: 'Has a lanyard. People obey lanyards.' },
  { id: 'suit-tailored', name: 'Charcoal Two-Piece', slot: 'suit', tier: 3, price: 520, colors: { body: '#33383f', trim: '#c9a227' }, perk: { stat: 'logic', amount: 1 }, blurb: 'Quietly expensive, which is the expensive kind.' },
  { id: 'suit-counsel', name: 'Counsel Robe, Unbuttoned', slot: 'suit', tier: 4, price: 900, colors: { body: '#1e1e22', trim: '#8b1e3f' }, perk: { stat: 'composure', amount: 2 }, blurb: 'Borrowed. Absolutely not returning it.' },
  { id: 'suit-state', name: 'Diplomatic Morning Coat', slot: 'suit', tier: 6, price: 2400, colors: { body: '#1b2733', trim: '#dfe6ee' }, perk: { stat: 'charisma', amount: 2 }, blurb: 'Enters a room before you do.' },

  { id: 'accent-none', name: 'No Tie', slot: 'accent', tier: 1, price: 0, colors: { body: '#d8dde6' }, blurb: 'Deliberate untidiness is still a statement.' },
  { id: 'accent-tie', name: 'Regimental Tie', slot: 'accent', tier: 2, price: 140, colors: { body: '#8b1e3f', trim: '#f0e6c8' }, perk: { stat: 'logic', amount: 1 }, blurb: 'Signals that you have been inside a system.' },
  { id: 'accent-scarf', name: 'Worn Silk Scarf', slot: 'accent', tier: 3, price: 300, colors: { body: '#c9a227' }, perk: { stat: 'charisma', amount: 1 }, blurb: 'One good colour, held hostage by a collar.' },
  { id: 'accent-pin', name: 'Lapel Pin, Unofficial', slot: 'accent', tier: 4, price: 620, colors: { body: '#5b8cc8' }, perk: { stat: 'research', amount: 1 }, blurb: 'Nobody can ask what it means without admitting they noticed.' },

  { id: 'glasses-none', name: 'No Glasses', slot: 'glasses', tier: 1, price: 0, colors: { body: '#c98f6a' }, blurb: 'Eyes on the room.' },
  { id: 'glasses-round', name: 'Round Wire Frames', slot: 'glasses', tier: 2, price: 160, colors: { body: '#2c2f36' }, perk: { stat: 'logic', amount: 1 }, blurb: 'Buys you four seconds of assumed competence.' },
  { id: 'glasses-thick', name: 'Heavy Acetate', slot: 'glasses', tier: 3, price: 380, colors: { body: '#141821' }, perk: { stat: 'research', amount: 1 }, blurb: 'Makes a footnote look like a threat.' },
  { id: 'glasses-visors', name: 'Mirror Visor', slot: 'glasses', tier: 5, price: 1100, colors: { body: '#7fd8ff' }, perk: { stat: 'composure', amount: 1 }, blurb: 'They cannot see your eyes. That is the point.' },

  { id: 'case-canvas', name: 'Scuffed Satchel', slot: 'briefcase', tier: 1, price: 0, colors: { body: '#6b4a33' }, blurb: 'Contains crisps and one good chart.' },
  { id: 'case-hard', name: 'Hardshell Attaché', slot: 'briefcase', tier: 2, price: 220, colors: { body: '#2f3540', trim: '#9aa5b5' }, perk: { stat: 'composure', amount: 1 }, blurb: 'Clicks like a verdict.' },
  { id: 'case-leather', name: 'Oxblood Gladstone', slot: 'briefcase', tier: 4, price: 780, colors: { body: '#5a2b22', trim: '#c8a76a' }, perk: { stat: 'logic', amount: 1 }, blurb: 'Heavier than the file inside it.' },
  { id: 'case-diplomat', name: 'Diplomatic Courier Bag', slot: 'briefcase', tier: 6, price: 1900, colors: { body: '#1b2733', trim: '#009edb' }, perk: { stat: 'research', amount: 2 }, blurb: 'Sealed, and everyone can see that it is.' },
]

export const DEFAULT_AVATAR: AvatarConfig = {
  bodyId: 'student-a',
  suitId: 'suit-hoodie',
  accentId: 'accent-none',
  glassesId: 'glasses-none',
  briefcaseId: 'case-canvas',
}

/**
 * Rival body models keyed by persona. These ids are the ones verified against the
 * downloaded manifest; if a body is ever missing, <Character> renders a block figure
 * instead of dropping the actor out of the scene.
 */
export const RIVAL_BODIES: Record<string, string> = {
  dani: 'student-b',
  marco: 'opponent-casual',
  bea: 'audience-a',
  hollis: 'speaker-suitable',
  ima: 'speaker-suitable-f',
  rashid: 'clerk',
  yuki: 'speaker-suitable-f',
  eoin: 'speaker-casual-2',
  sol: 'speaker-suitable-2',
  nadia: 'audience-c',
}

export const JUDGE_BODY = 'judge'
export const BAILIFF_BODY = 'bailiff'

export const SLOTS: AvatarSlot[] = ['suit', 'accent', 'glasses', 'briefcase']

export function itemsForSlot(slot: AvatarSlot): AvatarItem[] {
  return AVATAR_ITEMS.filter((i) => i.slot === slot)
}

export function avatarItem(id: string): AvatarItem | undefined {
  return AVATAR_ITEMS.find((i) => i.id === id)
}

export function defaultAvatarForTier(tier: number): AvatarConfig {
  const pick = (slot: AvatarSlot): string => {
    const options = itemsForSlot(slot).filter((i) => i.tier <= tier)
    return options.length ? options[options.length - 1].id : itemsForSlot(slot)[0].id
  }
  const body = tier >= 4 ? 'speaker-suitable' : tier >= 3 ? 'speaker-casual-2' : 'student-a'
  return { bodyId: body, suitId: pick('suit'), accentId: pick('accent'), glassesId: pick('glasses'), briefcaseId: pick('briefcase') }
}

/** Gear perks folded into the effective stats a match runs on. */
export function effectiveStats(base: Stats, owned: string[]): Stats {
  const out: Stats = { ...base }
  for (const id of owned) {
    const item = avatarItem(id)
    if (item?.perk) out[item.perk.stat] = Math.min(12, out[item.perk.stat] + item.perk.amount)
  }
  return out
}
