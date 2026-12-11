import { useEffect, useState } from 'react'
import { useGavel } from '../state/store'
import { BENCH_LINES } from '../game/content/script'
import { BENCH as BENCH_VOICE } from '../game/content/voices'
import { libraryStats, loadVoiceIndex, speakAs, stopSpeech } from '../game/audio'

/**
 * The only audio controls the game needs, shared by the title screen and the hub so a player can
 * settle the sound once and see the same state in both places. A choice held must read as held, which
 * is what the pressed attribute plus the shared selected-control styling are for.
 */
export function VoiceControls({ compact = false }: { compact?: boolean }) {
  const voice = useGavel((s) => s.voice)
  const setVoice = useGavel((s) => s.setVoice)
  const say = useGavel((s) => s.say)
  const [library, setLibrary] = useState<{ rendered: number; authored: number } | null>(null)

  useEffect(() => {
    let live = true
    // The index has to be read before counts mean anything, and a missing index is not an error.
    loadVoiceIndex().then(() => {
      if (live) {
        const { rendered, authored } = libraryStats()
        setLibrary({ rendered, authored })
      }
    })
    return () => {
      live = false
    }
  }, [])

  const testTheBench = async () => {
    stopSpeech()
    const list = BENCH_LINES.solid
    const line = list[Math.floor(Math.random() * list.length)]
    if (!voice.muted && voice.volume > 0) {
      say('The bench is speaking.')
      await speakAs(BENCH_VOICE, line, voice.volume, voice.synthFallback)
      return
    }
    say('Sound is muted — unmute to hear it.')
  }

  return (
    <div className={`voice ${compact ? 'voice--compact' : ''}`}>
      <div className="voice__row">
        <button
          type="button"
          className={`chip ${!voice.muted ? 'chip--on' : ''}`}
          aria-pressed={!voice.muted}
          onClick={() => setVoice({ muted: !voice.muted })}
        >
          {voice.muted ? 'Sound off' : 'Sound on'}
        </button>
        <button
          type="button"
          className={`chip ${voice.synthFallback ? 'chip--on' : ''}`}
          aria-pressed={voice.synthFallback}
          disabled={voice.muted}
          title="Lines that were never rendered to a file — including anything you type yourself — are spoken by your browser's own voice."
          onClick={() => setVoice({ synthFallback: !voice.synthFallback })}
        >
          {voice.synthFallback ? 'Browser voice fills gaps' : 'Rendered clips only'}
        </button>
        <button type="button" className="btn btn--tiny" onClick={testTheBench}>
          Hear the bench
        </button>
      </div>

      <label className="voice__row voice__slider">
        <span className="meta__label">Level</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(voice.volume * 100)}
          disabled={voice.muted}
          onChange={(e) => setVoice({ volume: Number(e.target.value) / 100 })}
        />
        <strong>{voice.muted ? 0 : Math.round(voice.volume * 100)}%</strong>
      </label>

      {!compact && (
        <p className="voice__note">
          {library && library.rendered > 0
            ? `${library.rendered} of ${library.authored} authored lines are rendered on this device. The rest use the browser voice.`
            : 'No voice pack found. Run `npm run voice` with an ElevenLabs key to render them; until then everything is spoken by the browser.'}
        </p>
      )}
    </div>
  )
}
