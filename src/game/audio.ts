import { clipId, clipPath, VOICE_IDS, voiceScript, type VoiceId, type VoiceIndex } from './content/script'
import { castById } from './content/voices'
import type { SpeechClip } from './types'

/**
 * Playback for the authored voice library, with nothing React in it.
 *
 * Two sources, one queue. A line that was rendered offline plays as a file; a line that was not —
 * typed free text, or a clip the local render pass has not produced yet — is spoken by the browser's
 * own synthesiser, and if synthesis is unavailable the game simply stays quiet. A missing voice pack
 * must never cost a turn, hold up the reveal, or throw inside the match loop.
 *
 * The index of rendered files is fetched once from `assets/voice/index.json`, written by
 * `scripts/render-voice.mjs`. Absent that file everything degrades to synthesis, which is the state a
 * fresh clone is in: the game is fully voiced by the OS voice and costs nothing to run.
 */

const INDEX_URL = `${import.meta.env.BASE_URL}assets/voice/index.json`

let index: VoiceIndex | null = null
let indexFailed = false

export async function loadVoiceIndex(): Promise<VoiceIndex> {
  if (index) return index
  if (indexFailed) return { voices: {} }
  try {
    const res = await fetch(INDEX_URL, { cache: 'no-store' })
    if (!res.ok) throw new Error(String(res.status))
    index = (await res.json()) as VoiceIndex
    return index
  } catch {
    indexFailed = true
    return { voices: {} }
  }
}

export function clipReady(voice: VoiceId, text: string): boolean {
  const ids = index?.voices[voice]
  return !!ids && ids.includes(clipId(text))
}

/** How much of the library this machine can actually play, for the settings readout. */
export function libraryStats(): { rendered: number; authored: number; voices: VoiceId[] } {
  const script = voiceScript()
  let authored = 0
  let rendered = 0
  for (const voice of VOICE_IDS) {
    const list = script[voice] ?? []
    authored += list.length
    for (const line of list) if (clipReady(voice, line.text)) rendered += 1
  }
  return { rendered, authored, voices: VOICE_IDS.slice() }
}

export interface SpeakOptions {
  voice: VoiceId
  volume: number
  /** Browser synthesis for anything with no rendered file. Off leaves those lines silent. */
  synth: boolean
  /** Only used by synthesised speech; rendered clips carry their own delivery. */
  rate?: number
  pitch?: number
  lang?: string
}

let current: HTMLAudioElement | null = null
let token = 0

export function stopSpeech(): void {
  token += 1
  if (current) {
    current.pause()
    current.src = ''
    current = null
  }
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
}

/**
 * Play one line. Resolves when it finishes, or immediately if nothing can say it, so a sequence can
 * be awaited without ever blocking the match on an audio failure.
 */
export async function speakLine(text: string, opts: SpeakOptions): Promise<void> {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean || opts.volume <= 0) return
  const my = token

  if (clipReady(opts.voice, clean)) {
    await new Promise<void>((resolve) => {
      const audio = new Audio(clipPath(opts.voice, clean))
      audio.volume = Math.min(1, Math.max(0, opts.volume))
      current = audio
      const done = () => {
        if (current === audio) current = null
        resolve()
      }
      audio.onended = done
      audio.onerror = done
      // A tab that blocks autoplay resolves through the catch instead of hanging the reveal.
      audio.play().catch(done)
      // Safety net: a clip that never signals cannot hold the queue forever.
      window.setTimeout(done, Math.max(4000, estimateMs(clean)))
    })
    if (token !== my) return
    return
  }

  if (opts.synth) await synthesize(clean, opts)
}

function estimateMs(text: string): number {
  // Roughly 15 characters a second, plus a beat per sentence, clamped to something sane.
  const sentences = (text.match(/[.!?]/g) ?? []).length
  return Math.min(30_000, (text.length / 15 + sentences * 0.35) * 1000)
}

let preferredVoice: SpeechSynthesisVoice | null = null

function pickSynthVoice(lang: string): SpeechSynthesisVoice | null {
  if (typeof speechSynthesis === 'undefined') return null
  const voices = speechSynthesis.getVoices()
  if (!voices.length) return null
  const exact = voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase())
  const family = voices.find((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()))
  if (exact) return exact
  if (family) return family
  return preferredVoice ?? voices[0]
}

function synthesize(text: string, opts: SpeakOptions): Promise<void> {
  if (typeof speechSynthesis === 'undefined') return Promise.resolve()
  return new Promise((resolve) => {
    const utter = new SpeechSynthesisUtterance(text)
    utter.rate = opts.rate ?? 1
    utter.pitch = opts.pitch ?? 1
    utter.volume = Math.min(1, Math.max(0, opts.volume))
    const lang = opts.lang ?? 'en-GB'
    const voice = pickSynthVoice(lang)
    if (voice) {
      utter.voice = voice
      utter.lang = voice.lang
    } else {
      utter.lang = lang
    }
    const my = token
    const done = () => resolve()
    utter.onend = done
    utter.onerror = done
    speechSynthesis.speak(utter)
    // Chrome can fail to fire onend for an empty or interrupted queue.
    window.setTimeout(() => {
      if (token === my) resolve()
    }, Math.max(1200, estimateMs(text) + 800))
  })
}

/** Per-speaker colouring for the synthesised path, taken from the cast rather than a second table. */
function castProfile(voice: VoiceId): Pick<SpeakOptions, 'rate' | 'pitch' | 'lang'> {
  const entry = castById(voice)
  return entry ? entry.synth : {}
}

export function speakAs(voice: VoiceId, text: string, volume: number, synth: boolean): Promise<void> {
  return speakLine(text, { voice, volume, synth, ...castProfile(voice) })
}

/**
 * Speak a whole turn in order. A clip that quotes the other side plays in the rival's voice, which is
 * how a rebuttal can hand their own recorded sentence back to them.
 */
export async function speakSequenceAs(
  voice: VoiceId,
  clips: SpeechClip[],
  volume: number,
  synth: boolean,
  rivalVoice?: VoiceId,
): Promise<void> {
  for (const c of clips) {
    if (volume <= 0) return
    const speaker = c.voice === 'rival' && rivalVoice ? rivalVoice : voice
    await speakLine(c.text, { voice: speaker, volume, synth, ...castProfile(speaker) })
  }
}
