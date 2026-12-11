import { useMemo } from 'react'
import { Character, type CharacterAction } from './assets/Character'
import { Prop } from './assets/Prop'
import { seatRotation, seatingFor, standingFor } from './Arena'
import { BAILIFF_BODY, JUDGE_BODY, RIVAL_BODIES, avatarItem } from '../game/content/avatars'
import type { AvatarConfig, MatchState, SeatId } from '../game/types'
import type { Venue } from '../game/content/venues'

/**
 * Everything the characters do is derived from match state. No animation is triggered by a
 * UI event, which is what keeps the 3D layer honest: a replayed state produces the same
 * performance, and a networked client will animate identically to the host.
 */

export interface ActorCues {
  home: CharacterAction
  away: CharacterAction
  judge: CharacterAction
  gallery: CharacterAction
}

const REBUTTAL_LANDING = 10

function cueForSeat(state: MatchState, seat: SeatId): CharacterAction {
  const speaking = state.phase === 'reveal' ? state.active : null
  const verdict = state.lastVerdict
  const author = state.log.length ? state.log[state.log.length - 1].argument.seat : null
  const interrupted = state.interrupt?.valid ? state.interrupt.against : null
  const settled = state.phase === 'verdict' || state.phase === 'interlude'

  if (speaking === seat) return state.pending?.intent === 'closing' ? 'point' : 'speak'
  if (interrupted === seat) return 'rattle'
  if (settled && author === seat && verdict) {
    if (verdict.evidence >= REBUTTAL_LANDING) return 'celebrate'
    if (verdict.fallacies.length) return 'rattle'
    return 'nod'
  }
  if (speaking !== null && speaking !== seat) return 'notes'
  return 'idle'
}

export function actorCues(state: MatchState): ActorCues {
  const verdict = state.lastVerdict
  const gallery: CharacterAction =
    state.phase === 'interlude'
      ? state.crowd > 12
        ? 'nod'
        : state.crowd < -12
          ? 'boo'
          : 'idle'
      : state.phase === 'verdict' && verdict
        ? verdict.crowdSwing > 5
          ? 'celebrate'
          : verdict.crowdSwing < -5 || verdict.fallacies.length
            ? 'boo'
            : 'nod'
        : state.phase === 'reveal'
          ? 'sit'
          : 'idle'

  return {
    home: cueForSeat(state, 'home'),
    away: cueForSeat(state, 'away'),
    judge: state.phase === 'verdict' ? 'point' : state.phase === 'reveal' ? 'notes' : 'idle',
    gallery,
  }
}

function suitTint(slotId: string, fallback: string): string {
  return avatarItem(slotId)?.colors.body ?? fallback
}

interface ActorsProps {
  state: MatchState
  venue: Venue
}

export function Debaters({ state, venue }: ActorsProps) {
  const cues = actorCues(state)
  const spots = standingFor(venue)
  const { home, away } = state

  return (
    <group>
      <Character
        id={home.avatar.bodyId}
        position={[spots.home.x, spots.home.y, spots.home.z]}
        rotation={[0, seatRotation('home'), 0]}
        action={cues.home}
        tint={suitTint(home.avatar.suitId, '#2f3f5c')}
        speed={1 + home.stats.charisma * 0.015}
      />
      <Character
        id={away.avatar.bodyId || RIVAL_BODIES[away.personaId ?? ''] || 'speaker-suitable'}
        position={[spots.away.x, spots.away.y, spots.away.z]}
        rotation={[0, seatRotation('away'), 0]}
        action={cues.away}
        tint={suitTint(away.avatar.suitId, '#5a2b22')}
        speed={1 + away.stats.charisma * 0.015}
      />

      {/* The bench and the officer of the court double as a cue for where the camera goes. */}
      <Character
        id={JUDGE_BODY}
        position={[spots.judge.x, spots.judge.y, spots.judge.z]}
        rotation={[0, 0, 0]}
        action={cues.judge}
        tint={venue.palette.trim}
      />
      {venue.tier >= 4 ? (
        <Character
          id={BAILIFF_BODY}
          position={[spots.home.x + 2.3, 0, 2.9]}
          rotation={[0, -0.9, 0]}
          action={state.phase === 'reveal' ? 'speak' : 'idle'}
        />
      ) : null}

      <Prop role="gavel" position={[spots.judge.x + 0.5, spots.judge.y + 0.1, spots.judge.z + 0.3]} tint={venue.palette.trim} />
    </group>
  )
}

const GALLERY_BODIES = [
  'audience-a', 'audience-b', 'audience-c', 'student-a', 'student-b',
  'student-c', 'speaker-casual', 'opponent-casual', 'clerk', 'speaker-suitable',
]

/**
 * A dozen rigged bodies, each with its own mixer and phase offset, so the room never syncs
 * into one clapping organism. Ids come from the verified manifest; a missing body degrades to
 * the block figure inside <Character> rather than leaving an empty chair.
 */
export function Crowd({ venue, state }: ActorsProps) {
  return <Gallery venue={venue} action={actorCues(state).gallery} />
}

function Gallery({ venue, action }: { venue: Venue; action: CharacterAction }) {
  const seats = useMemo(() => seatingFor(venue.tier), [venue.tier])
  const rgb = useMemo(() => {
    const hex = venue.palette.accent.replace('#', '')
    const n = Number.parseInt(hex.slice(0, 6) || '4a5568', 16)
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] as const
  }, [venue.palette.accent])

  return (
    <group>
      {seats.map((seat, i) => (
        <Character
          key={`${venue.id}-seat-${i}`}
          id={GALLERY_BODIES[i % GALLERY_BODIES.length]}
          position={seat.pos}
          rotation={[0, seat.rotY, 0]}
          action={action === 'idle' && seat.seated ? 'sit' : action}
          phase={(i % 5) * 0.35}
          speed={0.9 + (i % 3) * 0.08}
          tint={i % 4 === 0 ? undefined : galleryTint(rgb, i)}
        />
      ))}
    </group>
  )
}

/**
 * The hub screens show the same room with nobody arguing: the player's own figure at the
 * home podium, dressed with whatever is currently equipped, which is what makes the wardrobe
 * screen read as a preview instead of a colour picker.
 */
export function LobbyScene({ venue, avatar }: { venue: Venue; avatar: AvatarConfig }) {
  const spots = standingFor(venue)
  return (
    <group>
      <Character
        id={avatar.bodyId}
        position={[spots.home.x, spots.home.y, spots.home.z]}
        rotation={[0, seatRotation('home'), 0]}
        action="idle"
        tint={suitTint(avatar.suitId, '#2f3f5c')}
      />
      <Character
        id={JUDGE_BODY}
        position={[spots.judge.x, spots.judge.y, spots.judge.z]}
        rotation={[0, 0, 0]}
        action="notes"
        tint={venue.palette.trim}
      />
      <Gallery venue={venue} action="idle" />
    </group>
  )
}

/** Deterministic per-seat variation so the gallery reads as a crowd, not a stencil. */
function galleryTint(accent: readonly [number, number, number], index: number): string {
  const shade = 0.42 + ((index * 37) % 55) / 100
  const channel = (base: number, weight: number) => Math.round(Math.min(255, (base * weight + shade) * 255))
  return `rgb(${channel(accent[0], 0.35)},${channel(accent[1], 0.3)},${channel(accent[2], 0.25)})`
}
