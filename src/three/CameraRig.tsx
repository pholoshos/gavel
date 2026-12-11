import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import gsap from 'gsap'
import * as THREE from 'three'
import { standingFor } from './Arena'
import type { MatchState, SeatId } from '../game/types'
import type { Venue } from '../game/content/venues'

/**
 * Camera language for a debate: wide when nobody has the floor, tight on whoever does, a pan
 * to the bench when the bench speaks, and a shake when an objection lands. Driven purely by
 * match state, so nothing needs to "tell" the camera anything.
 */

interface Pose {
  cam: [number, number, number]
  look: [number, number, number]
  fov: number
}

/** The room is 13 m wide, so an offset seat-side lens has to stop short of the wall. */
function clampX(x: number, limit: number): number {
  return Math.max(-limit, Math.min(limit, x))
}

function poseFor(state: MatchState, venue: Venue, seat: SeatId | 'wide' | 'judge'): Pose {
  const spots = standingFor(venue)
  const speaker = seat === 'wide' ? null : seat === 'judge' ? spots.judge : spots[seat]
  // Home argues from the -x side of the room, so its lens crosses to +x; the mirror holds for away.
  const side = seat === 'home' ? -1 : seat === 'away' ? 1 : 0

  if (seat === 'wide' || !speaker) {
    // High enough to see over the gallery's heads: at floor level the audience fills the frame
    // instead of framing it.
    return { cam: [0, 5.6, 11.4], look: [0, 0.8, -1.8], fov: 38 }
  }
  if (seat === 'judge') {
    // In the aisle just in front of the gallery, high enough to clear the seated heads. From the
    // back wall the bench is forty metres of room away; from here it fills the frame.
    return { cam: [0.35, 2.75, spots.home.z + 1.55], look: [spots.judge.x, spots.judge.y + 0.4, spots.judge.z], fov: 40 }
  }

  const closing = state.pending?.intent === 'closing' || state.spotlight === seat
  if (closing) {
    // The streak payoff: low, tight, and just far enough across the speaker's line of sight that
    // the face reads three-quarter instead of square on.
    return {
      cam: [clampX(speaker.x - side * 2.6, 5.2), 1.6, speaker.z - 1.4],
      look: [speaker.x, speaker.y + 1.25, speaker.z],
      fov: 32,
    }
  }

  // Debaters address the bench, so the lens crosses to the far side of the room and looks back
  // down the podium. Close enough to read the face, far enough that the lectern, the wall and the
  // window behind them are still in shot. Aiming at the chest keeps the head inside the band of
  // screen the arena panel cannot reach.
  return {
    cam: [clampX(speaker.x - side * 4.0, 5.8), 2.45, speaker.z - 2.6],
    look: [speaker.x, speaker.y + 1.0, speaker.z],
    fov: 40,
  }
}

function seatForPhase(state: MatchState): SeatId | 'wide' | 'judge' {
  switch (state.phase) {
    case 'briefing':
      return 'wide'
    case 'speech':
    case 'reveal':
      return state.active
    case 'verdict':
      return 'judge'
    case 'interlude':
      return 'wide'
    case 'finished':
      return state.winner ?? 'wide'
  }
}

interface CameraRigProps {
  state: MatchState
  venue: Venue
  /** Multiplies move duration so a paused or scrubbed scene does not fight the timeline. */
  urgency?: number
}

export function CameraRig({ state, venue, urgency = 1 }: CameraRigProps) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const proxy = useMemo(() => ({ x: 0, y: 5.6, z: 11.4, tx: 0, ty: 0.8, tz: -1.8, fov: 38, shake: 0 }), [])
  const look = useRef(new THREE.Vector3(0, 0.8, -1.8))
  const lastInterrupt = useRef<number | null>(null)

  // One tween target per state beat; gsap owns the interpolation so the cuts stay smooth.
  useEffect(() => {
    const pose = poseFor(state, venue, seatForPhase(state))
    const duration = (seatForPhase(state) === 'wide' ? 1.5 : 1.05) / urgency
    gsap.killTweensOf(proxy)
    gsap.to(proxy, {
      x: pose.cam[0],
      y: pose.cam[1],
      z: pose.cam[2],
      tx: pose.look[0],
      ty: pose.look[1],
      tz: pose.look[2],
      fov: pose.fov,
      duration,
      ease: 'power3.inOut',
      overwrite: true,
    })
  }, [state.phase, state.active, state.revision, state.pending?.id, venue, urgency, proxy, state.spotlight, state.winner])

  // An objection is the one moment the camera is allowed to be rough.
  useEffect(() => {
    if (!state.interrupt || lastInterrupt.current === state.revision) return
    lastInterrupt.current = state.revision
    gsap.killTweensOf(proxy, 'shake')
    proxy.shake = 0
    gsap.to(proxy, {
      shake: state.interrupt.valid ? 1 : 0.45,
      duration: 0.12,
      yoyo: true,
      repeat: 3,
      ease: 'power2.out',
      onComplete: () => {
        proxy.shake = 0
      },
    })
  }, [state.interrupt, state.revision, proxy])

  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    // Handheld float: without it the whole scene reads as a locked-off render.
    const drift = Math.sin(t * 0.42) * 0.05
    const bob = Math.cos(t * 0.31) * 0.032
    const s = proxy.shake
    camera.position.set(
      proxy.x + drift + (s ? (Math.random() - 0.5) * 0.19 * s : 0),
      proxy.y + bob + (s ? (Math.random() - 0.5) * 0.19 * s : 0),
      proxy.z + (s ? (Math.random() - 0.5) * 0.1 * s : 0),
    )
    look.current.set(proxy.tx, proxy.ty, proxy.tz)
    camera.lookAt(look.current)
    if (Math.abs(camera.fov - proxy.fov) > 0.01) {
      camera.fov = proxy.fov
      camera.updateProjectionMatrix()
    }
  })

  return null
}

/** A slow dolly used on the title screen and the results screen. */
export function OrbitIdle({ active }: { active: boolean }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  useFrame(({ clock }) => {
    if (!active) return
    const t = clock.elapsedTime * 0.06
    // Sweeping a full circle would put the lens behind a wall, so it arcs through the open
    // end of the room only.
    const a = Math.sin(t) * 0.55
    camera.position.set(Math.sin(a) * 9.2, 5.4 + Math.sin(t * 1.7) * 0.3, Math.cos(a) * 9.2)
    camera.lookAt(0, 0.8, -1.8)
    if (Math.abs(camera.fov - 38) > 0.01) {
      camera.fov = 38
      camera.updateProjectionMatrix()
    }
  })
  return null
}
