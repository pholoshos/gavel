import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { VOICE_IDS, clipId, voiceScript } from '../src/game/content/script'
import type { VoiceId } from '../src/game/content/script'

/**
 * The pack on disk is the only thing that makes a match sound like a room of people rather than one
 * flat narrator, and it fails silently: a clip that is missing is spoken by browser synthesis, which
 * is audible only to someone playing the game. These checks are the difference between "the render
 * finished" and "the render covers what the game will actually ask for".
 */
const ROOT = resolve(__dirname, '..')
const PACK = join('public', 'assets', 'voice')
const indexPath = resolve(ROOT, PACK, 'index.json')

function join(...parts: string[]) {
  return parts.join('/')
}

const index = existsSync(indexPath)
  ? (JSON.parse(readFileSync(indexPath, 'utf8')) as { model: string; voices: Record<string, string[]> })
  : { model: '', voices: {} }

const script = voiceScript()
const rendered = (Object.keys(index.voices) as VoiceId[]).filter((v) => VOICE_IDS.includes(v))

/**
 * Deliberately unvoiced, not broken: the ElevenLabs allowance ran out after rank five. Anything else
 * failing here means a render was interrupted, an authored line was edited, or a new voice was cast
 * without being rendered — `npm run voice` resumes and never re-bills a clip that already exists.
 */
const DEFERRED: VoiceId[] = ['eoin', 'sol', 'nadia']

describe('the rendered voice pack', () => {
  it('exists and is readable by the game', () => {
    expect(existsSync(indexPath), 'run `npm run voice` to build the pack').toBe(true)
    expect(rendered.length).toBeGreaterThan(0)
  })

  /** Every file the index promises has to be there, or playback 404s mid-sentence. */
  it('lists nothing it does not actually hold', () => {
    for (const voice of rendered) {
      for (const id of index.voices[voice]) {
        expect(existsSync(resolve(ROOT, PACK, voice, `${id}.mp3`)), `${voice}/${id}.mp3 is listed but absent`).toBe(true)
      }
    }
  })

  /**
   * The important direction: for a voice the pack claims, every line that voice could ever be asked to
   * say must have a file. A gap here is a rival who switches to a robotic browser voice mid-speech,
   * which is exactly the seam this whole library exists to remove.
   */
  it('covers every authored line for every voice it claims', () => {
    for (const voice of rendered) {
      const have = new Set(index.voices[voice])
      const missing = script[voice].filter((line) => !have.has(clipId(line.text)))
      expect(missing.map((m) => `${m.section}/${m.key}: ${m.text.slice(0, 40)}`), `${voice} has unrendered authored lines`).toEqual([])
    }
  })

  /**
   * A stale id means the words changed: the old clip still sits on disk, billed and unreachable, while
   * the new wording has no file at all. Caught here rather than heard as a robotic line in a match.
   */
  it('holds no orphan from wording that has since been edited', () => {
    for (const voice of rendered) {
      const authored = new Set(script[voice].map((line) => clipId(line.text)))
      const orphans = index.voices[voice].filter((id) => !authored.has(id))
      expect(orphans, `${voice} carries clips for text the script no longer contains`).toEqual([])
    }
  })

  it('defers only the voices the allowance could not reach', () => {
    expect(VOICE_IDS.filter((v) => !rendered.includes(v)).sort()).toEqual([...DEFERRED].sort())
  })

  it('never leaves a debater seat without some voice', () => {
    // A rival outside the pack still speaks: each persona has its own synthesis rate and pitch.
    const synthOnly = DEFERRED.filter((v) => !rendered.includes(v))
    expect(synthOnly.length).toBeLessThan(VOICE_IDS.length - 2)
  })

  /**
   * Clips are keyed by text hash, so two voices rendering the same sentence produce two files rather
   * than one shared one. Worth asserting: it is why a partial cast sounds coherent instead of odd.
   */
  it('keeps the shared wording of two voiced rivals in two separate files', () => {
    const a = script.dani.map((l) => clipId(l.text))
    const b = script.marco.map((l) => clipId(l.text))
    const shared = a.filter((id) => b.includes(id))
    expect(shared.length).toBeGreaterThan(0)
    const inA = index.voices.dani.filter((id) => shared.includes(id))
    const inB = index.voices.marco.filter((id) => shared.includes(id))
    expect(inA.length).toBe(inB.length)
    expect(inA.length).toBeGreaterThan(0)
  })
})
