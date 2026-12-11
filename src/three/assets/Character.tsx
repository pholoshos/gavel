import { Suspense, useEffect, useMemo, type ReactElement } from 'react'
import { useGLTF, useAnimations } from '@react-three/drei'
import type { ThreeElements } from '@react-three/fiber'
import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { CHARACTER_METRES_PER_UNIT, assetUrl, characterIndex, useManifestState, type ManifestCharacter } from './manifest'
import { BlockPerson } from './Procedural'

/**
 * The debaters and the audience. Kenney's Mini characters ship rigged with 33 embedded
 * clips, so `interact-*` is the assertive point, `emote-yes` is the room nodding along and
 * `emote-no` is what a lost round looks like from the gallery — no animation authoring, no
 * retargeting, and the fallback block figure keeps the scene alive if the pack is absent.
 */

export type CharacterAction =
  | 'idle'
  | 'speak'
  | 'point'
  | 'nod'
  | 'boo'
  | 'notes'
  | 'sit'
  | 'rattle'
  | 'celebrate'

const CLIP_FOR: Record<CharacterAction, string[]> = {
  idle: ['idle', 'static'],
  speak: ['interact-right', 'interact-left', 'idle'],
  point: ['interact-left', 'interact-right', 'idle'],
  nod: ['emote-yes', 'idle'],
  boo: ['emote-no', 'idle'],
  notes: ['holding-both', 'idle'],
  sit: ['sit', 'idle'],
  rattle: ['crouch', 'emote-no', 'idle'],
  celebrate: ['emote-yes', 'interact-right', 'idle'],
}

type Placement = Pick<ThreeElements['group'], 'position' | 'rotation' | 'scale'>

export interface CharacterProps extends Placement {
  /** Character id from the manifest, e.g. "speaker-suitable". */
  id: string
  action?: CharacterAction
  /** Recolours the body mesh; ignored by the block fallback. */
  tint?: string
  skin?: string
  /** Stagger so a row of twelve does not move as one organism. */
  phase?: number
  speed?: number
  fallback?: ReactElement
}

export function Character({ id, action = 'idle', tint, phase = 0, speed = 1, position, rotation, scale, fallback }: CharacterProps) {
  const { status, manifest } = useManifestState()
  const entry = status === 'ready' ? characterIndex(manifest).get(id) : undefined

  if (status !== 'ready') {
    return <BlockPerson position={position} rotation={rotation} scale={scale} body={tint ?? '#2f3f5c'} gesture={action === 'point' ? 1 : 0} seated={action === 'sit'} />
  }

  if (!entry) {
    return (
      <group position={position} rotation={rotation} scale={scale}>
        {fallback ?? <BlockPerson body={tint ?? '#2f3f5c'} />}
      </group>
    )
  }

  return (
    <group position={position} rotation={rotation} scale={scale}>
      <Suspense fallback={<BlockPerson body={tint ?? '#2f3f5c'} />}>
        <RiggedCharacter entry={entry} action={action} tint={tint} phase={phase} speed={speed} />
      </Suspense>
    </group>
  )
}

interface RiggedProps {
  entry: ManifestCharacter
  action: CharacterAction
  tint?: string
  phase: number
  speed: number
}

function RiggedCharacter({ entry, action, tint, phase, speed }: RiggedProps) {
  const gltf = useGLTF(assetUrl(entry.file))
  // SkeletonUtils clone (not Object3D.clone) is what keeps skin binding intact per copy.
  const object = useMemo(() => {
    const source = gltf.scene.getObjectByName(entry.nodeName) ?? gltf.scene
    const cloned = cloneSkinned(source) as THREE.Group
    cloned.traverse((child) => {
      if (!(child instanceof THREE.Mesh) && !(child instanceof THREE.SkinnedMesh)) return
      child.castShadow = true
      if (!tint) return
      // Single-material meshes keep a single material: three only resolves an array material
      // through geometry groups, so wrapping one mesh in a list makes the body vanish.
      child.material = Array.isArray(child.material)
        ? child.material.map((m) => tintMaterial(m, tint))
        : tintMaterial(child.material, tint)
    })
    return cloned
  }, [gltf, entry.nodeName, tint])

  const { actions, mixer } = useAnimations(gltf.animations, object)

  useEffect(() => {
    const name = CLIP_FOR[action].find((clip) => actions[clip]) ?? 'idle'
    const next = actions[name] ?? actions[Object.keys(actions)[0]]
    if (!next) return
    next.reset()
    next.time = phase
    next.setEffectiveTimeScale(speed)
    next.setEffectiveWeight(1)
    next.loop = action === 'celebrate' || action === 'rattle' ? THREE.LoopOnce : THREE.LoopRepeat
    next.clampWhenFinished = true
    next.fadeIn(0.18)
    for (const [key, other] of Object.entries(actions)) {
      if (other && key !== name) other.fadeOut(0.18)
    }
    next.play()
  }, [action, actions, phase, speed, mixer])

  // Packs differ: an audience body from one zip stands a metre taller than a debater from
  // another, so each rig is measured against its own bind pose rather than trusting one shared
  // unit scale. Without this the gallery looms over the bench and eats the furniture behind it.
  const figureScale = useMemo(() => normaliseHeight(object), [object])

  return (
    <group scale={figureScale}>
      <primitive object={object} />
    </group>
  )
}

const FIGURE_METRES = 1.75

/** Skinned geometry reports its bind pose, which is the only stable standing height to measure. */
function normaliseHeight(object: THREE.Object3D): number {
  const box = new THREE.Box3().setFromObject(object)
  const size = new THREE.Vector3()
  box.getSize(size)
  if (size.y <= 0.1) return CHARACTER_METRES_PER_UNIT
  return FIGURE_METRES / size.y
}

/** Suits and skins are recoloured by multiplying, so the tint is lifted toward white to keep faces readable. */
function tintMaterial(material: THREE.Material, tint: string): THREE.Material {
  if (!(material instanceof THREE.MeshStandardMaterial) && !(material instanceof THREE.MeshPhysicalMaterial)) {
    return material
  }
  const next = material.clone()
  next.color.multiply(new THREE.Color(tint)).lerp(new THREE.Color('#ffffff'), 0.55)
  return next
}

/** Warms rigged characters before the arena mounts so nobody pops in mid-speech. */
export function preloadCharacters(characters: ManifestCharacter[], ids: string[]): void {
  for (const entry of characters) {
    if (ids.includes(entry.id)) useGLTF.preload(assetUrl(entry.file))
  }
}
