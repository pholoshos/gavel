import { Suspense, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { AdaptiveDpr, Environment, Html, Lightformer, SoftShadows } from '@react-three/drei'
import * as THREE from 'three'
import { Arena, standingFor } from './Arena'
import { Crowd, Debaters, LobbyScene, actorCues } from './Actors'
import { CameraRig, OrbitIdle } from './CameraRig'
import type { AvatarConfig, MatchState, SeatId } from '../game/types'
import { DEFAULT_AVATAR } from '../game/content/avatars'
import type { Venue } from '../game/content/venues'

/**
 * Lighting does most of the work in a low-poly scene. Three states: neutral room, warm
 * key on whoever holds the floor, and the Closing Statement look where everything else drops
 * away. All three are the same rig with different intensities, so there is no pop between them.
 */

interface SceneProps {
  /** Null on the hub screens, where the room is a backdrop rather than a live match. */
  state: MatchState | null
  venue: Venue
  /** The equipped look, used to dress the lobby figure when there is no match. */
  avatar?: AvatarConfig
  children?: ReactNode
}

interface AimedSpotProps {
  position: [number, number, number]
  aim: [number, number, number]
  intensity: number
  color: string
  angle?: number
  penumbra?: number
  castShadow?: boolean
}

function AimedSpot({ position, aim, intensity, color, angle = 0.62, penumbra = 0.75, castShadow = false }: AimedSpotProps) {
  const light = useRef<THREE.SpotLight>(null)
  useEffect(() => {
    const instance = light.current
    if (!instance) return
    instance.target.position.set(aim[0], aim[1], aim[2])
    instance.target.updateMatrixWorld()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aim.join(',')])
  return <spotLight ref={light} position={position} angle={angle} penumbra={penumbra} intensity={intensity} color={color} castShadow={castShadow} />
}

export function Scene({ state, venue, avatar, children }: SceneProps) {  const p = venue.palette
  const closing = state?.pending?.intent === 'closing' || (state?.spotlight ?? null) !== null
  const focus: SeatId | null = state && (state.phase === 'reveal' || state.phase === 'speech') ? state.active : null
  const spots = standingFor(venue)

  return (
    <Canvas
      shadows
      dpr={[1, 1.9]}
      gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: closing ? 0.95 : 1.1 }}
      camera={{ position: [0, 5.6, 11.4], fov: 38, near: 0.1, far: 70 }}
    >
      <color attach="background" args={[p.fog]} />
      <fog attach="fog" args={[p.fog, 22, 52]} />
      <SoftShadows size={18} samples={9} focus={0.6} />

      <ambientLight intensity={closing ? 0.32 : 0.62} color={p.fill} />
      <hemisphereLight args={[p.key, p.floor, closing ? 0.25 : 0.5]} />
      <directionalLight
        position={[4.5, 7.5, 5.5]}
        intensity={closing ? 0.55 : 1.35}
        color={p.key}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-11}
        shadow-camera-right={11}
        shadow-camera-top={11}
        shadow-camera-bottom={-11}
        shadow-bias={-0.0012}
      />

      {/* Speaker key lights exist for both seats so the camera can cut without relighting.
          The target is not in the scene graph, so its world matrix is refreshed by hand. */}
      <AimedSpot
        position={[spots.home.x + 0.6, 3.4, spots.home.z + 1.9]}
        aim={[spots.home.x, 1.1, spots.home.z]}
        intensity={(focus === 'home' ? (closing ? 34 : 20) : 4) * (closing ? 1.2 : 1)}
        color={p.rim}
        castShadow={focus === 'home'}
      />
      <AimedSpot
        position={[spots.away.x - 0.6, 3.4, spots.away.z + 1.9]}
        aim={[spots.away.x, 1.1, spots.away.z]}
        intensity={focus === 'away' ? (closing ? 34 : 20) : 4}
        color={p.rim}
        castShadow={focus === 'away'}
      />
      <pointLight position={[0, 2.4, -4.4]} intensity={closing ? 8 : 16} color={p.key} distance={9} decay={2} />
      <pointLight position={[0, 2.2, 4.6]} intensity={9} color={p.fill} distance={11} decay={2} />

      <Suspense fallback={null}>
        <Environment resolution={128} frames={1}>
          <Lightformer intensity={1.1} position={[0, 4, 6]} scale={[9, 4, 1]} color={p.key} />
          <Lightformer intensity={0.6} position={[-6, 3, -4]} scale={[6, 3, 1]} color={p.fill} />
        </Environment>
        <Arena venue={venue} dimmed={closing} />
        {state ? (
          <>
            <Debaters state={state} venue={venue} />
            <Crowd state={state} venue={venue} />
            <ScoreBurst state={state} venue={venue} />
            <HitSparks state={state} venue={venue} />
          </>
        ) : (
          <LobbyScene venue={venue} avatar={avatar ?? DEFAULT_AVATAR} />
        )}
      </Suspense>

      {state ? <CameraRig state={state} venue={venue} /> : <OrbitIdle active />}
      {children}
      <AdaptiveDpr pixelated />
    </Canvas>
  )
}

/** Floating score. Rendered as in-scene DOM rather than troika text so it needs no font
 *  download and stays crisp at any zoom. */
function ScoreBurst({ state, venue }: { state: MatchState; venue: Venue }) {
  const spots = standingFor(venue)
  const last = state.log[state.log.length - 1]
  if (state.phase !== 'verdict' || !last) return null
  const seat: SeatId = last.argument.seat
  const at = seat === 'home' ? spots.home : spots.away
  const { scores } = last.verdict

  return (
    <Html position={[at.x, at.y + 1.95, at.z]} center distanceFactor={9} zIndexRange={[20, 0]} className="pointer-events-none">
      <div className={`burst burst--${seat}`} key={`${seat}-${state.revision}`}>
        <span className="burst__points">+{last.verdict.evidence}</span>
        <span className="burst__axis">
          EVID {scores.validity} · REL {scores.alignment} · REB {scores.rebuttal} · DEL {scores.delivery}
        </span>
        {last.verdict.crowdSwing !== 0 ? (
          <span className="burst__crowd">
            CROWD {last.verdict.crowdSwing > 0 ? '+' : ''}
            {last.verdict.crowdSwing}
          </span>
        ) : null}
      </div>
    </Html>
  )
}

const SPARK_COUNT = 16

/** Cheap instanced sparks fired once per strong landing. */
function HitSparks({ state, venue }: { state: MatchState; venue: Venue }) {
  const group = useRef<THREE.Group>(null)
  const life = useRef(0)
  const spots = standingFor(venue)
  const cues = actorCues(state)
  const seat: SeatId = state.log[state.log.length - 1]?.argument.seat ?? 'home'
  const origin = seat === 'home' ? spots.home : spots.away
  const strong = state.phase === 'verdict' && (cues[seat] === 'celebrate' || state.interrupt?.valid)

  const seeds = useMemo(
    () =>
      Array.from({ length: SPARK_COUNT }, (_, i) => ({
        dir: new THREE.Vector3(Math.sin(i * 2.4), 0.6 + (i % 5) * 0.22, Math.cos(i * 1.7)).normalize(),
        speed: 1.1 + (i % 4) * 0.45,
        size: 0.035 + (i % 3) * 0.016,
      })),
    [],
  )

  useFrame((_, dt) => {
    if (strong && life.current <= 0) life.current = 1
    if (!group.current) return
    life.current = Math.max(0, life.current - dt * 1.5)
    group.current.visible = life.current > 0
    group.current.children.forEach((child, i) => {
      const seed = seeds[i]
      const t = 1 - life.current
      child.position.set(origin.x + seed.dir.x * seed.speed * t, origin.y + 1.3 + seed.dir.y * t * 1.5 - t * t * 1.1, origin.z + seed.dir.z * seed.speed * t)
      const mat = (child as THREE.Mesh).material as THREE.MeshBasicMaterial
      mat.opacity = life.current
      child.scale.setScalar(0.6 + life.current * 0.8)
    })
  })

  return (
    <group ref={group} visible={false}>
      {seeds.map((seed, i) => (
        <mesh key={i} position={[origin.x, origin.y + 1.3, origin.z]}>
          <boxGeometry args={[seed.size, seed.size, seed.size]} />
          <meshBasicMaterial transparent opacity={0} color={venue.palette.trim} toneMapped={false} />
        </mesh>
      ))}
    </group>
  )
}
