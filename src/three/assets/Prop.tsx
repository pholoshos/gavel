import { Suspense, useMemo, type ReactElement } from 'react'
import { useGLTF } from '@react-three/drei'
import type { ThreeElements } from '@react-three/fiber'
import * as THREE from 'three'
import { METRES_PER_UNIT, assetUrl, resolveRole, useManifestState, type ManifestProp, type Manifest } from './manifest'
import { PROCEDURAL_FOR } from './Procedural'

/**
 * One component for every placed object in the arena. It asks the manifest for a role,
 * uses the GLTF when the pack actually has one, and otherwise draws the procedural
 * stand-in — so a missing pack degrades the look, never the game.
 */

type Placement = Pick<ThreeElements['group'], 'position' | 'rotation' | 'scale'>

export interface PropProps extends Placement {
  /** Game-facing role id from the manifest, e.g. "podium". */
  role: string
  tint?: string
  /** Extra multiplier on top of the manifest's metres-per-unit. */
  fit?: number
  /** Used when no model exists; defaults to the procedural library entry for the role. */
  fallback?: ReactElement
}

export function Prop({ role, tint, fit = 1, position, rotation, scale, fallback }: PropProps) {
  const { status, manifest } = useManifestState()
  const Builder = PROCEDURAL_FOR[role]

  if (status !== 'ready') {
    return Builder ? <>{Builder({ position, rotation, scale, color: tint })}</> : null
  }

  const { direct, composed } = resolveRole(manifest, role)

  if (composed.length) {
    return (
      <group position={position} rotation={rotation} scale={scale}>
        {composed.map((entry, i) => (
          <Suspense key={entry.id} fallback={null}>
            <group position={[0, i * 0.34, 0]}>
              <GLTFProp entry={entry} tint={tint} fit={fit} />
            </group>
          </Suspense>
        ))}
      </group>
    )
  }

  if (direct) {
    return (
      <group position={position} rotation={rotation} scale={scale}>
        <Suspense fallback={Builder ? <>{Builder({ color: tint })}</> : null}>
          <GLTFProp entry={direct} tint={tint} fit={fit} />
        </Suspense>
      </group>
    )
  }

  if (fallback) {
    return (
      <group position={position} rotation={rotation} scale={scale}>
        {fallback}
      </group>
    )
  }

  return Builder ? <>{Builder({ position, rotation, scale, color: tint })}</> : null
}

interface GLTFProps {
  entry: ManifestProp
  tint?: string
  fit?: number
}

/**
 * The arena is authored in metres, and `scaleHint` is the pack's metres-per-model-unit, so the
 * hint is the scale: a Kenney desk is 0.38 units tall and 0.38 × 2 = 0.77 m, which is what the
 * procedural stand-in for the same role is built at.
 */
function GLTFProp({ entry, tint, fit = 1 }: GLTFProps) {
  const gltf = useGLTF(assetUrl(entry.file))
  const scene = useMemo(() => {
    const source = gltf.scene.getObjectByName(entry.nodeName) ?? gltf.scene
    const cloned = source.clone(true)
    cloned.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return
      obj.castShadow = true
      obj.receiveShadow = true
      if (!tint) return
      // A single-material mesh must keep a single material: three only draws array materials
      // through geometry groups, and GLTF meshes without multiple materials have none, so
      // wrapping one in an array makes the whole prop silently disappear.
      obj.material = Array.isArray(obj.material)
        ? obj.material.map((m) => tintMaterial(m, tint))
        : tintMaterial(obj.material, tint)
    })
    return cloned
  }, [gltf, entry.nodeName, tint])

  const unit = (entry.scaleHint ?? METRES_PER_UNIT) * fit

  return (
    <group scale={unit}>
      <primitive object={scene} />
    </group>
  )
}

function tintMaterial(material: THREE.Material, tint: string): THREE.Material {
  if (!(material instanceof THREE.MeshStandardMaterial) && !(material instanceof THREE.MeshPhysicalMaterial)) {
    return material
  }
  const next = material.clone()
  next.color.multiply(new THREE.Color(tint)).lerp(new THREE.Color('#ffffff'), 0.4)
  next.roughness = Math.min(0.95, next.roughness + 0.06)
  return next
}

/** Warms the loader cache so a role does not pop in during a camera move. */
export function preloadRoles(manifest: Manifest, roles: string[]): void {
  for (const role of roles) {
    const { direct, composed } = resolveRole(manifest, role)
    for (const entry of [direct, ...composed]) {
      if (entry) useGLTF.preload(assetUrl(entry.file))
    }
  }
}
