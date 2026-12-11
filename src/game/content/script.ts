import type { BenchBucket } from '../judge/buckets'
import type { FallacyType, WinPath } from '../types'
import { PERSONAS } from './personas'
import {
  CHAIR_INTERRUPT_LINES,
  CLOSING_LINES,
  FALLACY_TEMPLATES,
  OBJECTION_LINES,
  PREMISE_FRAMES,
  REBUTTAL_LEADS,
  STANCE_OPENERS,
  TONE_FLOURISH,
} from './rhetoric'
import { COUNTERS, FACTS } from './cards'
import type { Tone } from '../types'

/**
 * Every word the game is able to say, written down before it is ever heard.
 *
 * Nothing in here interpolates. No motion title, no side label, no opponent name, no quoted
 * headline — those stay on the HUD, where they are free to change every match. The reason is
 * hard rather than stylistic: a line whose wording depends on the current fixture cannot be
 * rendered to an MP3 at build time, so the constraint that keeps the voice library finite is
 * the same constraint that makes playback free and instant. If a sentence needs the opponent's
 * name to work, it belongs on screen and not in the speaker.
 *
 * `voiceScript()` is the single authority for what exists as speech. The render script walks it
 * to produce the audio, and the player walks it to decide whether a clip is ready or has to fall
 * back to browser synthesis. They can never disagree because they read the same table.
 */

export const VOICE_IDS = ['bench', 'player', ...PERSONAS.map((p) => p.id)] as const
export type VoiceId = (typeof VOICE_IDS)[number]

/** Who narrates the room, opens and closes the match, and takes the floor for the player. */
export const NARRATOR_VOICES: VoiceId[] = ['bench']
/** Voices that deliver an argument, i.e. everything that can sit in a debater's seat. */
export const DEBATER_VOICES: VoiceId[] = ['player', ...PERSONAS.map((p) => p.id)]

export type ScriptSection =
  | 'intro'
  | 'opener'
  | 'premise'
  | 'claim'
  | 'flourish'
  | 'rebuttal'
  | 'fallacy'
  | 'closing'
  | 'quip'
  | 'riposte'
  | 'objection'
  | 'chair'
  | 'bench'
  | 'sustain'
  | 'overrule'
  | 'spotlight'
  | 'result'
  | 'promotion'

export interface ScriptLine {
  /** Stable, human-readable address used by the player: `bench.off-topic#1`. */
  key: string
  section: ScriptSection
  text: string
}

/* ------------------------------------------------------------------ *
 * The bench: predefined rulings, keyed by what the scorer decided.
 * ------------------------------------------------------------------ */

/**
 * The alignment answers. `bucketFor` collapses any verdict into exactly one of these, so the
 * chair's reply is written in advance instead of generated per turn — which is also what makes
 * a replay speak the identical sentence. Discipline outranks quality in the bucket order, so a
 * punished speech never hears praise.
 */
export const BENCH_LINES: Record<BenchBucket, string[]> = {
  'off-topic': [
    'That was an argument. It was not about this motion.',
    'I have to stop you there. The question in front of the room is a different one.',
    'Nothing in that submission touches the motion. Come back to it or give up the floor.',
  ],
  countered: [
    'Counsel has the point. The last speech was built on that flaw and it has been pulled out from under it.',
    'That is a clean counter. The bench strikes their reasoning, not their conclusion.',
    'Accepted and recorded. The other side has been shown arguing past the question.',
  ],
  fallacy: [
    'That is a fallacy and the bench will not carry it for you.',
    'You have replaced a reason with a picture. Move on.',
    'I will let the sentence stand, but it proves nothing and you know exactly why.',
  ],
  'self-contradiction': [
    'You have cited two sources that cannot both be true. Pick one and defend it.',
    'Your own file contradicts itself. The bench cannot weight a thing both ways.',
    'That is the second card today which undoes the first. Which one is your evidence?',
  ],
  inadmissible: [
    'That grade of material does not clear the bar in this venue. Bring something harder.',
    'Anecdote is not admissible here. It has been heard, and it will not count.',
    'This is below the standard this bench requires, and you came here knowing that.',
  ],
  'phantom-fact': [
    'That is not in your briefcase. You cannot enter what you never studied.',
    'The bench finds no such card on your record. The citation is struck.',
    'You named a source you do not hold. That is not argument, it is decoration.',
  ],
  'reused-fact': [
    'You have read that card before. The second reading says less, not more.',
    'Same evidence again. Repetition is not corroboration.',
    'A file is thin when one card has to carry an entire case.',
  ],
  stalling: [
    'You are filling the clock. Say the thing or hand the floor back.',
    'That was padding. This bench does not score breath.',
    'Words with no claim underneath them. Next.',
  ],
  'no-evidence': [
    'Assertion. There was nothing behind it you were willing to name.',
    'You have told the room what to think and not why. That is the weakest thing at this table.',
    'No card, no figure, no source. The bench cannot build a finding out of confidence.',
  ],
  'strong-evidence': [
    'That is properly sourced and it is the strongest thing said today. Credit where it is due.',
    'The bench accepts that evidence at full weight. The other side now has to answer it.',
    'Hard material, correctly used. I have entered it in full.',
  ],
  'strong-rebuttal': [
    'You met their actual point and you broke it. That is what this round is for.',
    'That is a direct answer to the last speech, and it lands.',
    'The bench notes you engaged the argument rather than the speaker. Well done.',
  ],
  'weak-rebuttal': [
    'You did not answer them. You waited for them to stop talking.',
    'Their last point is still standing, and now it is the only one on the record.',
    'Rebuttal is the cheapest point in this room and you left it on the table.',
  ],
  'crowd-pleaser': [
    'The room is with you. I will not pretend that it is not.',
    'That was delivered to the gallery as much as to the bench, and it worked.',
    'You have the room. Now give them something to keep.',
  ],
  'poor-delivery': [
    'You lost the room before you lost the argument. Sit up and speak to them.',
    'That was read at the desk, not given to the room.',
    'The delivery cost you points you had already earned.',
  ],
  'credit-alignment': [
    'You stayed on the motion and used its own words. That is worth real credit here.',
    'The bench credits your reading of the question. It is the correct reading.',
    'You argued the motion in front of you rather than the one you carried in.',
  ],
  'credit-validity': [
    'Your evidence holds up under this venue and its rules. That is the axis you are winning on.',
    'The file is good and the bench accepts what you entered.',
    'Weighted properly, your evidence carries this turn on its own.',
  ],
  'credit-rebuttal': [
    'You answered them directly. That is where your points are coming from.',
    'Responsiveness is your strongest axis in this exchange and it is credited.',
    'The bench accepts the rebuttal. Their case is the one that has to move.',
  ],
  'credit-delivery': [
    'You held the room. Delivery is what you are scoring on.',
    'That was paced, pitched and aimed at the gallery. It counted.',
    'The register suited the mood of this round and the bench has marked it.',
  ],
  'warn-alignment': [
    'You drifted from the motion. Answer the question that is actually written down.',
    'Your evidence is fine and your relevance is not. Fix that next turn.',
    'The bench cannot credit alignment you never engaged with.',
  ],
  'warn-validity': [
    'Your evidence is the weak part of a decent speech. Cite something harder.',
    'You are arguing on feeling where the room is waiting for a source.',
    'The numbers did not carry. Bring a card that does.',
  ],
  'warn-rebuttal': [
    'Their case is untouched. Quote them, then take it apart.',
    'You argued your own line twice and answered nothing.',
    'Rebuttal is where this turn is losing, and it is the easiest place to win it back.',
  ],
  'warn-delivery': [
    'You are ahead on substance and behind on delivery. Speak to the room, not to me.',
    'The register fought the mood of the round, and the mood won.',
    'Pace, pitch and eye contact — you gave the bench half of each.',
  ],
  mixed: [
    'One axis carried that turn and three did not. The bench marks what it heard.',
    'Uneven. Strong where you were prepared, thin where you were not.',
    'There was one excellent sentence in that. You built nothing around it.',
  ],
  solid: [
    'Even work. Nothing to strike and nothing to celebrate.',
    'Accepted in full. You are holding the middle of this exchange.',
    'The bench has no complaint about that turn and no reason to move the room.',
  ],
}

/* ------------------------------------------------------------------ *
 * The chair: calls made while someone is still standing.
 * ------------------------------------------------------------------ */

export const CHAIR_CALLS: Record<string, string[]> = {
  'off-topic': CHAIR_INTERRUPT_LINES,
  drift: [
    'The bench warns the speaker. You are off the motion and the clock has not stopped.',
    'You have one sentence to get back to the question.',
    'Bring it to the motion. I will not ask twice.',
  ],
  timeout: [
    'Time. Counsel, sit down.',
    'The clock has taken the last word from you.',
    'Time is called. The bench has heard enough.',
  ],
  order: [
    'Order in this room.',
    'One speaker at a time.',
    'The bench will have silence, or it will have a shorter session.',
  ],
}

/** The interrupter's objection was sound. */
export const SUSTAIN_LINES = [
  'Sustained. Strike that from the record.',
  'Sustained. The bench agrees that was never evidence.',
  'Sustained, and the speaker will not repeat it.',
]

/** The interrupter objected to nothing and pays for the noise. */
export const OVERRULE_LINES = [
  'Overruled. There was nothing there to object to.',
  'Overruled, and the bench notes the interruption.',
  'Counsel, that is not an objection. It is a noise with your name on it.',
]

/** Awarded by a three-round streak: the cinematic Closing Statement. */
export const SPOTLIGHT_LINES = [
  'Three exchanges taken. Counsel, the floor and the light are yours.',
  'The bench will hear your closing without interruption. Make it the one the room repeats.',
  'You have held this room for three rounds. Say the last thing properly.',
]

/* ------------------------------------------------------------------ *
 * The match bookend: opens the room, ends it, then moves you on.
 * ------------------------------------------------------------------ */

export const INTRO_LINES = [
  'This room is now in session. The motion is before the bench, and both sides have it.',
  'We are in order. Speak to the question, not to each other, and keep to the clock.',
  'The bench has read the motion and will not repeat it. When you are ready.',
]

/** Spoken once per result, chosen by how the match was actually decided. */
export const RESULT_LINES: Record<'win' | 'loss', Record<WinPath, string[]>> = {
  win: {
    evidence: [
      'The finding is yours on the evidence. That was decided by what you put in the file.',
      'You carried the harder material and the other side never touched it. The bench finds for you.',
    ],
    composure: [
      'The finding is yours. Their nerve went before their case did.',
      'You did not need the last word. You needed the one before it, and they could not answer it.',
    ],
    crowd: [
      'The room decided this one, and it decided it for you.',
      'Whatever the bench makes of the file, the gallery has already voted.',
    ],
    forfeit: [
      'The other side has left the floor. The finding stands with you.',
      'It is recorded as a walkover. Take the result, and keep the lesson separate.',
    ],
    decision: [
      'On the points, the bench finds for you.',
      'Close on the record, and it goes to you. The bench has signed it.',
    ],
  },
  loss: {
    evidence: [
      'The other side carried the harder evidence and the finding follows it.',
      'You were out sourced. That is the whole of this decision.',
    ],
    composure: [
      'You lost your nerve before you lost the argument. That is the finding.',
      'The bench had enough of you long before the clock did. Study composure next.',
    ],
    crowd: [
      'The room went with them, and in this venue that is what counts.',
      'They had the gallery. Substance does not always decide a room this size.',
    ],
    forfeit: [
      'You gave up the floor. The record shows it as a resignation.',
      'The bench notes you stopped arguing. The finding goes to the other side.',
    ],
    decision: [
      'On the points, it goes to them.',
      'Not enough separated the two of you, and the bench had to choose. It did not choose you.',
    ],
  },
}

export const DRAW_LINES = [
  'The bench cannot separate these two cases. The finding is reserved and neither side carries it.',
  'Level on the record. I will not invent a winner out of a tie.',
]

/** Indexed by the tier you have just cleared (1..6). Entry 6 has no venue above it. */
export const PROMOTION_LINES: string[][] = [
  ['The classroom is behind you. The next room is bigger and it does not applaud a good line.'],
  [
    'You have carried a community hall. A board will not be moved by a crowd, only by a figure.',
    'Word of this has travelled. You are being booked into rooms where the clock is shorter.',
  ],
  [
    'Boards accept your finding. A court will make you prove every sentence twice.',
    'You are being read as a serious opponent now. The objections start arriving before you finish.',
  ],
  [
    'You have won in court. The chamber is louder, the rounds are longer and the stakes are public.',
    'The bench has signed for you. Next you argue where everyone in the building is listening.',
  ],
  [
    'The chamber knows your name. The summit only knows your record, and it reads it.',
    'You have carried a national room. What is left has no ceiling and no home side.',
  ],
  [
    'There is no higher room than this one. Argue it well, because there is nowhere above to go.',
    'This is the last floor in the game. Take it.',
  ],
]

/* ------------------------------------------------------------------ *
 * Debater fragments: the pieces a speech is assembled from.
 * ------------------------------------------------------------------ */

export const CLOSING_STATEMENT_LINES: string[] = CLOSING_LINES

/** Kept in rhetoric.ts so the committed fallacy and the detector that catches it stay together. */
export const FALLACY_LINES: Record<FallacyType, string[]> = FALLACY_TEMPLATES

/* ------------------------------------------------------------------ *
 * Assembly
 * ------------------------------------------------------------------ */

const TONES = Object.keys(TONE_FLOURISH) as Tone[]

function lines(section: ScriptSection, key: string | number, list: string[]): ScriptLine[] {
  return list.map((text, i) => ({ key: `${section}.${key}#${i}`, section, text }))
}

/** Everything the bench can say, independent of who is speaking. */
function benchLines(): ScriptLine[] {
  const out: ScriptLine[] = [...lines('intro', 'intro', INTRO_LINES)]
  for (const bucket of Object.keys(BENCH_LINES) as BenchBucket[]) {
    out.push(...lines('bench', bucket, BENCH_LINES[bucket]))
  }
  for (const [call, list] of Object.entries(CHAIR_CALLS)) out.push(...lines('chair', call, list))
  out.push(...lines('sustain', 'sustain', SUSTAIN_LINES))
  out.push(...lines('overrule', 'overrule', OVERRULE_LINES))
  out.push(...lines('spotlight', 'spotlight', SPOTLIGHT_LINES))
  for (const outcome of ['win', 'loss'] as const) {
    for (const path of Object.keys(RESULT_LINES[outcome]) as WinPath[]) {
      out.push(...lines('result', `${outcome}.${path}`, RESULT_LINES[outcome][path]))
    }
  }
  out.push(...lines('result', 'draw', DRAW_LINES))
  PROMOTION_LINES.forEach((list, i) => out.push(...lines('promotion', String(i + 1), list)))
  return out
}

/** Everything a debater can say: the assembled speech, the counter, the bait, the quip. */
function debaterLines(personaId: string | null): ScriptLine[] {
  const out: ScriptLine[] = [
    ...lines('opener', 'pro', STANCE_OPENERS.pro),
    ...lines('opener', 'con', STANCE_OPENERS.con),
    ...PREMISE_FRAMES.flatMap((p) => lines('premise', p.id, [p.text])),
    ...TONES.flatMap((tone) => lines('flourish', tone, TONE_FLOURISH[tone])),
    // Both halves of a rebuttal lead are fixed text; the quotation between them is replayed live
    // from the rival's own clip, so nothing here needs words the library does not already hold.
    ...REBUTTAL_LEADS.flatMap((lead) => [
      { key: `rebuttal.${lead.id}.before`, section: 'rebuttal' as const, text: lead.before },
      { key: `rebuttal.${lead.id}.after`, section: 'rebuttal' as const, text: lead.after },
    ]),
    ...lines('closing', 'closing', CLOSING_STATEMENT_LINES),
    ...lines('objection', 'object', OBJECTION_LINES),
    ...(Object.keys(FALLACY_LINES) as FallacyType[]).flatMap((f) => lines('fallacy', f, FALLACY_LINES[f])),
    ...COUNTERS.map((c) => ({ key: `riposte.${c.id}`, section: 'riposte' as const, text: c.riposte })),
  ]
  // Claims are briefcase contents, so a rival only needs the cards their tier can legally carry.
  const maxTier = personaId ? Math.max(...(PERSONAS.find((p) => p.id === personaId)?.tiers ?? [6])) : 6
  out.push(
    ...FACTS.filter((f) => f.tier <= maxTier).map((f) => ({
      key: `claim.${f.id}`,
      section: 'claim' as const,
      text: f.claim,
    })),
  )
  const persona = personaId ? PERSONAS.find((p) => p.id === personaId) : undefined
  if (persona) out.push(...lines('quip', persona.id, persona.quips))
  return out
}

/** The authoritative clip list: one entry per (voice, line) the game may ever need. */
export function voiceScript(): Record<VoiceId, ScriptLine[]> {
  const out = { bench: benchLines() } as Record<VoiceId, ScriptLine[]>
  for (const voice of DEBATER_VOICES) {
    const personaId = voice === 'player' ? null : voice
    const seen = new Set<string>()
    const kept: ScriptLine[] = []
    for (const line of debaterLines(personaId)) {
      // One file per wording: a tone flourish reused across motions is one clip, not four.
      if (seen.has(line.text)) continue
      seen.add(line.text)
      kept.push(line)
    }
    out[voice] = kept
  }
  return out
}

/** FNV-1a over the exact spoken text — the filename, and the only thing a clip cache keys on. */
export function clipId(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return `${(h >>> 0).toString(16).padStart(8, '0')}-${text.length.toString(36)}`
}

export const VOICE_DIR = 'assets/voice'

export function clipPath(voice: VoiceId, text: string): string {
  return `${import.meta.env.BASE_URL}${VOICE_DIR}/${voice}/${clipId(text)}.mp3`
}

export interface VoiceIndex {
  generatedAt?: string
  model?: string
  /** voice -> clip ids that actually exist on disk. Anything absent falls back to synthesis. */
  voices: Partial<Record<VoiceId, string[]>>
}

export const EMPTY_INDEX: VoiceIndex = { voices: {} }

/**
 * Reverse lookup from words back to their address in the script. A speech is assembled from
 * fragments, so a part that matches a known line can be played from the library while a part the
 * player typed themselves falls back to synthesis. Built once, on first use.
 */
let keyIndex: Map<string, string> | null = null

export function clipKeyFor(text: string): string | null {
  if (!keyIndex) {
    keyIndex = new Map<string, string>()
    for (const lines of Object.values(voiceScript())) {
      for (const line of lines) if (!keyIndex.has(line.text)) keyIndex.set(line.text, line.key)
    }
  }
  return keyIndex.get(text) ?? null
}

/** Deterministic variant choice: the same match replays with the same spoken lines. */
export function pickLine(list: string[], seed: string): string {
  if (list.length === 0) return ''
  let h = 0
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0
  return list[Math.abs(h) % list.length]
}

export function scriptStats(): { voices: number; clips: number; unique: number } {
  const script = voiceScript()
  const unique = new Set<string>()
  let clips = 0
  for (const lines of Object.values(script)) {
    clips += lines.length
    for (const l of lines) unique.add(l.text)
  }
  return { voices: Object.keys(script).length, clips, unique: unique.size }
}
