import { PERSONAS } from './personas'
import type { VoiceId } from './script'

/**
 * The cast: who says the lines in the script, and in whose voice.
 *
 * `elevenId` is the ElevenLabs voice this character is rendered with. It is an identifier, not a
 * credential — the key stays in `.env` and is read only by `scripts/render-voice.mjs` in Node, and
 * nothing in `src/` imports this file at runtime, so no id or secret reaches the browser. Swap an id
 * and re-render that voice with `npm run voice -- --voice=bench`; clips are keyed by their text, so an
 * unchanged line is not billed twice. Only ElevenLabs' own premade voices are cast here: the account
 * also holds cloned people, and a cloned real voice has no place in a shipped game.
 *
 * The synth profile is the fallback used when a clip has not been rendered: distinct rate and pitch per
 * speaker so a match still sounds like a room full of people rather than one flat narrator.
 */
export interface CastEntry {
  id: VoiceId
  /** Who the player sees when the line is attributed. */
  label: string
  character: string
  elevenId: string | null
  synth: { rate: number; pitch: number; lang: string }
}

const EN_GB = 'en-GB'

/** Personas read in the shape of their own difficulty: a rattled club kid talks fast, an ambassador does not. */
const SYNTH_BY_PERSONA: Record<string, { rate: number; pitch: number; lang: string }> = {
  dani: { rate: 1.14, pitch: 1.24, lang: EN_GB },
  marco: { rate: 1.04, pitch: 0.78, lang: 'en-US' },
  bea: { rate: 1.06, pitch: 1.14, lang: EN_GB },
  hollis: { rate: 0.98, pitch: 0.9, lang: 'en-US' },
  ima: { rate: 0.96, pitch: 1.04, lang: EN_GB },
  rashid: { rate: 0.9, pitch: 0.86, lang: EN_GB },
  yuki: { rate: 1.1, pitch: 0.98, lang: 'en-US' },
  eoin: { rate: 1.02, pitch: 1.08, lang: 'en-IE' },
  sol: { rate: 0.88, pitch: 0.92, lang: EN_GB },
  nadia: { rate: 1, pitch: 1.12, lang: EN_GB },
}

/** ElevenLabs premade ids, cast against the same shape the synth profile imitates. */
const ELEVEN_BY_PERSONA: Record<string, string> = {
  dani: 'cgSgspJ2msm6clMCkdW9', // Jessica — playful, bright: a club captain who is 16 and knows it
  marco: 'iP95p4xoKVk53GoZ742B', // Chris — charming, down-to-earth: the likeable opposition
  bea: 'FGY2WhTYpPnrIDTdsKH5', // Laura — enthusiastic: a residents organizer who will not sit down
  hollis: 'cjVigY5qzO86Huf0OWal', // Eric — smooth, trustworthy: a consultant sells the same way he bills
  ima: 'EXAVITQu4vr4xnSDxMaL', // Sarah — mature, reassuring, confident: a chief of staff never raises her voice
  rashid: 'onwK4e9ZLuTAKqWW03F9', // Daniel — steady: junior counsel reading a prepared brief
  yuki: 'XrExE9yKIg1WjnnlVkGX', // Matilda — knowledgeable, professional: a prosecutor with the file open
  eoin: 'N2lVS1w4EtoT3dr4eOWO', // Callum — husky trickster: a backbencher enjoying the noise
  sol: 'JBFqnCBsd6RMkjVDRZzb', // George — warm storyteller: a diplomat working a room
  nadia: 'hpp4J3VqNfWAUOO0d1Us', // Bella — professional, bright: a head of state on the world stage
}

export const CAST: CastEntry[] = [
  {
    id: 'bench',
    label: 'The Chair',
    character: 'Older, unhurried, amused by nothing except a properly cited figure.',
    elevenId: 'pqHfZKP75CvOlQylNhV4', // Bill — wise, mature, balanced
    synth: { rate: 0.92, pitch: 0.68, lang: EN_GB },
  },
  {
    id: 'player',
    label: 'You',
    character: 'Wherever you are on the ladder. The voice the room is asked to follow.',
    elevenId: 'CwhRBWXzGAHq8TQ4Fs17', // Roger — laid-back, resonant
    synth: { rate: 1.02, pitch: 1, lang: EN_GB },
  },
  ...PERSONAS.map((p) => ({
    id: p.id as VoiceId,
    label: p.name,
    character: `${p.title}. Default register ${p.tone}.`,
    elevenId: ELEVEN_BY_PERSONA[p.id] ?? null,
    synth: SYNTH_BY_PERSONA[p.id] ?? { rate: 1, pitch: 1, lang: EN_GB },
  })),
]

export const castById = (id: VoiceId): CastEntry | undefined => CAST.find((c) => c.id === id)

/** The seat's speaker: the player owns their voice, the rival is their persona. */
export function voiceForSeat(personaId: string | null | undefined): VoiceId {
  if (personaId && CAST.some((c) => c.id === personaId)) return personaId as VoiceId
  return 'player'
}

export const BENCH: VoiceId = 'bench'

/**
 * A person in the other chair has no persona card to read a voice off, so their seat is voiced by a stable
 * pick from their name: the same opponent sounds the same in every room, and neither chair ever speaks with
 * the player's own voice. Rivals only — the Bench and the player are not up for assignment.
 */
export function voiceForName(name: string): VoiceId {
  const rivals = PERSONAS.map((p) => p.id as VoiceId)
  if (!rivals.length) return 'player'
  let h = 0x811c9dc5
  for (const ch of String(name || 'opponent')) {
    h ^= ch.codePointAt(0) ?? 0
    h = Math.imul(h, 0x01000193)
  }
  return rivals[(h >>> 0) % rivals.length]
}
