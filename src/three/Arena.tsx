import { useMemo } from 'react'
import * as THREE from 'three'
import { Prop } from './assets/Prop'
import { Gavel, WallClock, Whiteboard, Microphone, Floor, Wall, Window, Plant, Column } from './assets/Procedural'
import type { Palette, Venue } from '../game/content/venues'

/**
 * Venues are authored as placement lists rather than bespoke scenes: the Kenney kit is
 * modular by design, so a courtroom and a boardroom are different arrangements of the same
 * 137 props plus a palette swap. Anything with no CC0 model at all (gavel, clock, whiteboard,
 * microphone) is built here so no venue has a hole in it.
 */

interface Placed {
  role: string
  pos: [number, number, number]
  rot?: [number, number, number]
  scale?: number
  tint?: string
  fit?: number
}

const ROOM = { w: 13, d: 11 }

function shell(palette: Palette): Placed[] {
  return [
    { role: 'venue-floor', pos: [0, 0, 0], tint: palette.floor },
    { role: 'venue-wall', pos: [0, 0, -ROOM.d / 2], tint: palette.wall },
    { role: 'venue-wall', pos: [-ROOM.w / 2, 0, 0], rot: [0, Math.PI / 2, 0], tint: palette.wall },
    { role: 'venue-wall', pos: [ROOM.w / 2, 0, 0], rot: [0, -Math.PI / 2, 0], tint: palette.wall },
  ]
}

function layoutFor(venue: Venue): Placed[] {
  const p = venue.palette
  const base = shell(p)

  if (venue.tier === 1) {
    return [
      ...base,
      { role: 'lecture-desk', pos: [-4.4, 0, -1.2], rot: [0, 0.5, 0], tint: p.trim },
      { role: 'lecture-desk', pos: [-2.35, 0, 0.3], rot: [0, Math.PI - 0.42, 0], tint: p.trim },
      { role: 'lecture-desk', pos: [2.35, 0, 0.3], rot: [0, Math.PI + 0.42, 0], tint: p.accent },
      { role: 'bookshelf-open', pos: [-6.1, 0, -4.4], rot: [0, 0.2, 0], tint: p.trim },
      { role: 'storage-shelf', pos: [6.1, 0, -4.2], rot: [0, -0.3, 0], tint: p.trim },
      { role: 'trophy-cup', pos: [-6.0, 1.76, -4.3], scale: 0.5, tint: p.trim },
      { role: 'pew-bench', pos: [0, 0, -3.1], rot: [0, 0, 0], tint: p.trim, scale: 1.1 },
      { role: 'platform-block', pos: [0, 0, -4.2], scale: 1.05, tint: p.wall },
      { role: 'banner-flag', pos: [5.4, 0.3, -4.6], tint: p.accent },
      { role: 'potted-plant', pos: [5.9, 0, 1.4], tint: p.accent },
      { role: 'ceiling-lamp', pos: [-3.4, 2.9, -0.6], scale: 1.2 },
      { role: 'ceiling-lamp', pos: [3.4, 2.9, -0.6], scale: 1.2 },
      { role: 'rug-rectangle', pos: [0, 0.01, 3.4], tint: p.trim },
    ]
  }

  if (venue.tier === 2) {
    return [
      ...base,
      { role: 'lecture-desk', pos: [0, 0, 1.25], tint: p.trim },
      { role: 'pew-bench', pos: [-3.2, 0, -1.4], rot: [0, 0.35, 0], tint: p.trim, scale: 1.2 },
      { role: 'pew-bench', pos: [3.2, 0, -1.4], rot: [0, -0.35, 0], tint: p.trim, scale: 1.2 },
      { role: 'audience-riser', pos: [0, 0, -4.2], scale: 0.9, tint: p.wall },
      { role: 'clerk-counter', pos: [-5.6, 0, 2.2], rot: [0, 0.9, 0], tint: p.trim },
      { role: 'vending-machine', pos: [6.0, 0, -3.4], tint: p.accent },
      { role: 'banner-flag', pos: [-6.0, 0.3, -4.4], tint: p.accent },
      { role: 'potted-plant', pos: [5.6, 0, 3.2], tint: p.accent },
      { role: 'pa-speaker', pos: [-5.9, 2.1, -2.4], tint: p.trim },
      { role: 'pa-speaker', pos: [5.9, 2.1, -2.4], tint: p.trim },
    ]
  }

  if (venue.tier === 3) {
    return [
      ...base,
      // tableCross is 1.66 m tall in the pack, so the boardroom table is three real-height
      // desks run end to end instead.
      { role: 'counsel-table', pos: [-1.95, 0, -0.6], scale: 1.15, tint: p.trim },
      { role: 'counsel-table', pos: [0, 0, -0.6], scale: 1.15, tint: p.trim },
      { role: 'counsel-table', pos: [1.95, 0, -0.6], scale: 1.15, tint: p.trim },
      { role: 'office-chair', pos: [-2.4, 0, 1.9], rot: [0, 0.2, 0], tint: p.trim },
      { role: 'office-chair', pos: [2.4, 0, 1.9], rot: [0, -0.2, 0], tint: p.trim },
      { role: 'display-screen', pos: [0, 1.3, -4.6], tint: p.accent },
      { role: 'lecture-desk', pos: [-3.6, 0, 1.2], rot: [0, 0.5, 0], tint: p.trim },
      { role: 'lounge-chair-relaxed', pos: [4.6, 0, 2.4], rot: [0, -0.9, 0], tint: p.trim },
      { role: 'rug-round', pos: [0, 0.01, 1.6], tint: p.trim },
      { role: 'desk-lamp', pos: [0, 0.78, -0.6], tint: p.accent },
      { role: 'potted-plant', pos: [-5.8, 0, 3.4], tint: p.trim },
    ]
  }

  // Tier 4+ read as the same kit dressed heavier: bench, rail, column, statue.
  return [
    ...base,
    { role: 'bench-low', pos: [0, 0, -3.9], scale: 1.6, tint: p.trim },
    { role: 'counsel-table', pos: [-3.1, 0, 0.4], rot: [0, 0.45, 0], tint: p.trim },
    { role: 'counsel-table', pos: [3.1, 0, 0.4], rot: [0, -0.45, 0], tint: p.trim },
    { role: 'witness-chair', pos: [0, 0, 1.9], rot: [0, Math.PI, 0], tint: p.trim },
    { role: 'barrier-rail', pos: [-1.9, 0, 2.9], rot: [0, 0.15, 0], tint: p.trim },
    { role: 'barrier-rail', pos: [1.9, 0, 2.9], rot: [0, -0.15, 0], tint: p.trim },
    { role: 'courtroom-column', pos: [-5.2, 0, -3.6], scale: 1.2, tint: p.wall },
    { role: 'courtroom-column', pos: [5.2, 0, -3.6], scale: 1.2, tint: p.wall },
    { role: 'courthouse-statue', pos: [0, 0, -4.9], scale: 0.8, tint: p.trim },
    { role: 'bookshelf-closed', pos: [-6.2, 0, 1.2], rot: [0, Math.PI / 2, 0], tint: p.trim },
    { role: 'banner-flag', pos: [-4.4, 0.4, -4.6], tint: p.accent },
    { role: 'banner-flag', pos: [4.4, 0.4, -4.6], tint: p.accent },
    { role: 'audience-riser', pos: [-2.6, 0, 4.4], scale: 1.2, tint: p.floor },
    { role: 'audience-riser', pos: [0, 0, 4.4], scale: 1.2, tint: p.floor },
    { role: 'audience-riser', pos: [2.6, 0, 4.4], scale: 1.2, tint: p.floor },
  ]
}

interface ArenaProps {
  venue: Venue
  /** Pushes the whole room into the spotlight state for a Closing Statement. */
  dimmed?: boolean
}

export function Arena({ venue, dimmed = false }: ArenaProps) {
  const placed = useMemo(() => layoutFor(venue), [venue])
  const p = venue.palette

  return (
    <group>
      {/* The manifest's floor/wall tiles are wide; a procedural shell backs them so the
          room never shows a seam at the edges of the frame. */}
      <Floor size={[ROOM.w + 2, 0.2, ROOM.d + 2]} color={p.floor} position={[0, -0.06, 0]} />
      <Wall width={ROOM.w + 2} height={3.4} color={p.wall} panelColor={p.trim} position={[0, 0, -ROOM.d / 2 - 0.1]} />
      <Wall width={ROOM.d + 2} height={3.4} color={p.wall} panelColor={p.trim} position={[-ROOM.w / 2 - 0.1, 0, 0]} rotation={[0, Math.PI / 2, 0]} />
      <Wall width={ROOM.d + 2} height={3.4} color={p.wall} panelColor={p.trim} position={[ROOM.w / 2 + 0.1, 0, 0]} rotation={[0, -Math.PI / 2, 0]} />

      {venue.tier === 1 ? (
        <>
          <Whiteboard position={[-2.2, 1.75, -ROOM.d / 2 + 0.12]} width={2.9} height={1.45} board={dimmed ? '#cfd6df' : '#f7f8f4'} frame={p.trim} />
          <WallClock position={[3.4, 2.5, -ROOM.d / 2 + 0.12]} rim={p.trim} />
          <Window position={[-ROOM.w / 2 + 0.06, 1.7, -1.2]} rotation={[0, Math.PI / 2, 0]} frame={p.trim} />
          <Window position={[-ROOM.w / 2 + 0.06, 1.7, 1.8]} rotation={[0, Math.PI / 2, 0]} frame={p.trim} />
          <StudentRows palette={p} />
        </>
      ) : null}

      {venue.tier >= 4 ? (
        <Gavel position={[0.5, 1.06, -3.72]} rotation={[0, 0.4, 0]} wood={p.trim} />
      ) : null}

      {venue.tier === 2 || venue.tier === 3 ? (
        <Microphone position={[0, 0.78, 1.28]} color={p.trim} />
      ) : null}

      {placed.map((item, i) => (
        <Prop
          key={`${item.role}-${i}`}
          role={item.role}
          position={item.pos}
          rotation={item.rot}
          scale={item.scale}
          tint={item.tint}
          fit={item.fit}
        />
      ))}

      {venue.tier === 5 || venue.tier === 6 ? (
        <>
          <Column position={[-3.4, 0, -4.4]} color={p.wall} height={3.2} />
          <Column position={[3.4, 0, -4.4]} color={p.wall} height={3.2} />
          <Plant position={[0, 0, 4.6]} pot={p.trim} leaves={p.accent} />
        </>
      ) : null}
    </group>
  )
}

/** Classroom seating: three rows of two-person desks, angled to the front. */
function StudentRows({ palette }: { palette: Palette }) {
  return (
    <group>
      {seatingFor(1)
        .filter((s) => s.desk)
        .map((s, i) => (
          <Prop
            key={i}
            role="student-desk"
            position={[s.pos[0], 0, s.pos[2]]}
            rotation={[0, s.rotY, 0]}
            tint={s.pos[2] < 3.5 ? palette.trim : undefined}
          />
        ))}
    </group>
  )
}

export interface SeatSpot {
  pos: [number, number, number]
  rotY: number
  seated: boolean
  /** Tier 1 only: a desk belongs at this seat, so seating and furniture never drift apart. */
  desk?: boolean
}

/** One source of truth for where the room's audience sits, shared by props and actors. */
export function seatingFor(tier: number): SeatSpot[] {
  if (tier === 1) {
    const rows = [3.1, 4.2, 5.3]
    const cols = [-3.25, -2.95, -1.25, -0.95, 0.95, 1.25, 2.95, 3.25]
    return rows.flatMap((z, r) =>
      cols.map((x, c) => ({
        pos: [x, r === 0 ? 0.42 : 0.44, z] as [number, number, number],
        rotY: Math.PI + (c - 3.5) * 0.05,
        seated: true,
        desk: c % 2 === 0,
      })),
    )
  }
  if (tier === 2) {
    return [
      ...[-4.1, -2.4, -0.7, 1.0, 2.7].map((x) => ({ pos: [x, 0.46, -1.05] as [number, number, number], rotY: 0.35, seated: true })),
      ...[-2.7, -1.0, 0.7, 2.4, 4.1].map((x) => ({ pos: [x, 0.46, -1.75] as [number, number, number], rotY: -0.35, seated: true })),
    ]
  }
  if (tier === 3) {
    return [
      [-2.9, 1.5], [-1.6, 2.0], [1.6, 2.0], [2.9, 1.5], [-3.4, -0.4], [3.4, -0.4], [-2.2, -2.2], [2.2, -2.2],
    ].map(([x, z]) => ({ pos: [x, 0.48, z] as [number, number, number], rotY: Math.atan2(-x, -z), seated: true }))
  }
  return [0, 1, 2].flatMap((r) =>
    [-2.4, -1.2, 0, 1.2, 2.4].map((x) => ({
      pos: [x, 0.5 + r * 0.42, 4.15 + r * 0.62] as [number, number, number],
      rotY: Math.PI,
      seated: true,
    })),
  )
}

/** Where each debater stands, per venue. Shared by the arena layout and the camera rig. */
const STAND_POS: Record<number, { home: [number, number, number]; away: [number, number, number]; judge: [number, number, number]; gallery: [number, number, number] }> = {
  1: { home: [-2.35, 0, 1.05], away: [2.35, 0, 1.05], judge: [0, 1.05, -3.5], gallery: [0, 0.45, 4.35] },
  2: { home: [-1.6, 0, 1.1], away: [1.6, 0, 1.1], judge: [0, 0.9, -2.6], gallery: [0, 0.85, -3.6] },
  3: { home: [-3.1, 0, 0.9], away: [1.9, 0, 1.6], judge: [0, 0.8, -1.9], gallery: [0, 0.45, 3.6] },
  4: { home: [-2.6, 0, 1.0], away: [2.6, 0, 1.0], judge: [0, 1.15, -3.6], gallery: [0, 0.75, 4.5] },
}

const DEFAULT_STAND = STAND_POS[4]

export interface StandingSpots {
  home: THREE.Vector3
  away: THREE.Vector3
  judge: THREE.Vector3
  gallery: THREE.Vector3
}

export function standingFor(venue: Venue): StandingSpots {
  const s = STAND_POS[venue.tier] ?? DEFAULT_STAND
  return {
    home: new THREE.Vector3(...s.home),
    away: new THREE.Vector3(...s.away),
    judge: new THREE.Vector3(...s.judge),
    gallery: new THREE.Vector3(...s.gallery),
  }
}

/**
 * The Kenney bodies look along +z with no rotation applied, and the bench sits at -z, so a
 * debater has to be turned about a half turn to address it. Angling inward keeps both speakers
 * on the same axis as the judge instead of staring past the back wall.
 */
export function seatRotation(seat: 'home' | 'away'): number {
  return Math.PI + (seat === 'home' ? -0.42 : 0.42)
}
