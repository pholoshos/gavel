import type { ArgumentTemplate, BuiltArgument, Motion, SeatId, SpeechClip, Tone } from '../types'
import { PREMISE_FRAMES, STANCE_OPENERS, TONE_FLOURISH, leadText, type RebuttalLead } from '../content/rhetoric'
import { clipKeyFor } from '../content/script'
import { factById } from '../content/cards'
import { tokenize } from '../judge/analyze'

export interface BuilderSelection {
  stance: 'pro' | 'con'
  premiseId: string
  factIds: string[]
  tone: Tone
  /** Optional player-written connective tissue spliced between the premise and the evidence. */
  bridge?: string
  /**
   * The bridge already split into speakable parts, used by a rebuttal lead that quotes the other
   * side: the two halves are library lines and the quotation in between replays the rival's own clip.
   */
  bridgeClips?: SpeechClip[]
}

let sequence = 0
function nextId(seat: SeatId): string {
  sequence += 1
  return `${seat}-${sequence.toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

/** Attach a fragment to the script if the exact words are in it, otherwise mark it for synthesis. */
export function clip(text: string, voice: SpeechClip['voice'] = 'self'): SpeechClip {
  const clean = text.replace(/\s+/g, ' ').trim()
  return { text: clean, key: clipKeyFor(clean), voice }
}

/**
 * A speech cut short by the clock still has to be spoken, not sung from the start again. Clips are
 * dropped once their opening offset passes the delivered length, and the clip that straddles the
 * cut keeps its (now truncated) words so the voice stops where the speaker did.
 */
export function trimClips(clips: SpeechClip[], chars: number): SpeechClip[] {
  const out: SpeechClip[] = []
  let used = 0
  for (const c of clips) {
    if (used >= chars) break
    const room = chars - used
    if (c.text.length > room) {
      out.push({ text: c.text.slice(0, room), key: null, voice: c.voice })
      break
    }
    out.push(c)
    used += c.text.length + 1
  }
  return out
}

export function headlineFor(text: string): string {
  const first = text.split(/(?<=[.!?])\s/)[0] ?? text
  const clean = first.replace(/\s+/g, ' ').trim()
  return clean.length > 96 ? `${clean.slice(0, 93).trimEnd()}…` : clean
}

export function premiseById(id: string) {
  return PREMISE_FRAMES.find((p) => p.id === id) ?? PREMISE_FRAMES[0]
}

/**
 * A rebuttal lead wrapped around what the other side actually said. The two halves come from the
 * library; the quotation is marked as the rival's voice so it replays the clip they originally used
 * rather than being performed in imitation of them.
 */
export function leadBridge(lead: RebuttalLead, headline: string): { bridge: string; bridgeClips: SpeechClip[] } {
  const quote = headline.replace(/[.\s]+$/, '')
  return {
    bridge: leadText(lead, headline),
    bridgeClips: [
      clip(lead.before),
      { text: quote, key: clipKeyFor(quote), voice: 'rival' },
      clip(lead.after),
    ],
  }
}

/**
 * One composer for both the sentence builder and the AI debater, so an argument the opponent
 * builds is scored by exactly the same rules as one the player builds — and spoken from the same
 * library. `text` is the prose on the record; `clips` is the same turn as speakable units in order,
 * each one resolved back to its entry in the authored script so the voice layer knows whether a
 * rendered file exists or the words have to be synthesised now.
 */
export function composeBuilt(
  seat: SeatId,
  round: number,
  motion: Motion,
  selection: BuilderSelection,
  intent: BuiltArgument['intent'] = round === 1 ? 'open' : 'rebut',
): BuiltArgument {
  const premise = premiseById(selection.premiseId)
  const claims = selection.factIds
    .slice(0, 2)
    .map((id) => factById(id)?.claim)
    .filter((c): c is string => !!c)
  const openers = STANCE_OPENERS[selection.stance]
  const opener = openers[(round + selection.stance.length) % openers.length]
  const flourish = TONE_FLOURISH[selection.tone][(round + seat.length) % TONE_FLOURISH[selection.tone].length]
  const sideLabel = selection.stance === 'pro' ? motion.sides.pro : motion.sides.con
  const bridge = selection.bridge?.trim()

  const evidence = claims.length
    ? `${premise.text}: ${claims.join(' Meanwhile, ')}`
    : `${premise.text}, and I will not dress that up as evidence.`
  const text = [opener, evidence, bridge || null, flourish].filter(Boolean).join(' ')

  const clips: SpeechClip[] = [
    clip(opener),
    clip(premise.text),
    ...claims.map((c) => clip(c)),
    ...(selection.bridgeClips?.length ? selection.bridgeClips : bridge ? [clip(bridge)] : []),
    clip(flourish),
  ]

  const template: ArgumentTemplate = {
    stance: sideLabel,
    premise: premise.label,
    factIds: [...selection.factIds],
    tone: selection.tone,
  }
  return {
    id: nextId(seat),
    seat,
    intent,
    text,
    clips,
    headline: headlineFor(text),
    template,
    factIds: [...selection.factIds],
    tone: selection.tone,
    round,
  }
}

export function composeFreeText(
  seat: SeatId,
  round: number,
  text: string,
  tone: Tone,
  factIds: string[] = [],
  intent: BuiltArgument['intent'] = round === 1 ? 'open' : 'rebut',
): BuiltArgument {
  const trimmed = text.replace(/\s+/g, ' ').trim()
  // Typed prose cannot be written in advance, so it carries no script key and the player
  // synthesises it. The cards it leans on are library lines and still play as rendered clips.
  const claims = factIds
    .map((id) => factById(id)?.claim)
    .filter((c): c is string => !!c)
    .map((c) => clip(c))
  return {
    id: nextId(seat),
    seat,
    intent,
    text: trimmed,
    clips: [clip(trimmed), ...claims],
    headline: headlineFor(trimmed),
    template: factIds.length ? { stance: 'free text', premise: 'Unframed', factIds: [...factIds], tone } : null,
    factIds: [...factIds],
    tone,
    round,
  }
}

export function composeClosing(
  seat: SeatId,
  round: number,
  motion: Motion,
  selection: BuilderSelection,
  closer: string,
): BuiltArgument {
  const base = composeBuilt(seat, round, motion, selection, 'closing')
  const text = `${base.text} ${closer}`
  return { ...base, text, clips: [...base.clips, clip(closer)], headline: headlineFor(text) }
}

/** Rough spoken length, used to pace the reveal and the delivery penalty. */
export function spokenSeconds(text: string, wordsPerSecond: number): number {
  return Math.max(1.5, tokenize(text).length / Math.max(1.2, wordsPerSecond))
}
