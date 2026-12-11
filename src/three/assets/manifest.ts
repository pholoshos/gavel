import { useSyncExternalStore } from 'react'

export interface ManifestProp {
  id: string
  category: string
  /** Relative to public/assets/. */
  file: string
  nodeName: string
  scaleHint: number
  tags: string[]
  pack: string
  sizeUnits?: [number, number, number]
  childNodes?: string[]
  meshNodes?: string[]
  texture?: string
  approximate?: boolean
}

export interface ManifestCharacter {
  id: string
  file: string
  nodeName: string
  animations: string[]
  allAnimations?: string[]
  tags: string[]
  pack: string
  scaleHint: number
  skeletonNodes?: string[]
  meshNodes?: string[]
  sizeUnits?: [number, number, number]
  texture?: string
}

export interface ManifestRole {
  id?: string | null
  compose?: string[]
  alternates?: string[]
  approximate?: boolean
  note?: string
}

export interface Manifest {
  version: number
  generatedAt?: string
  scale: { metresPerModelUnit: number; characterHeightUnits?: number; upAxis?: string }
  roles: Record<string, ManifestRole | null>
  unavailable: string[]
  loading?: { baseUrl?: string; textureDependency?: string }
  packs?: unknown
  props: ManifestProp[]
  characters: ManifestCharacter[]
}

export const EMPTY_MANIFEST: Manifest = {
  version: 0,
  scale: { metresPerModelUnit: 2, upAxis: 'Y' },
  roles: {},
  unavailable: [],
  props: [],
  characters: [],
}

/** Kenney characters are deliberately chibi at the prop scale; 2.6 puts them near 1.75m. */
export const METRES_PER_UNIT = 2
export const CHARACTER_METRES_PER_UNIT = 2.6

const listeners = new Set<() => void>()
let current: { status: 'loading' | 'ready' | 'missing'; manifest: Manifest } = {
  status: 'loading',
  manifest: EMPTY_MANIFEST,
}
let started = false

function notify() {
  for (const fn of listeners) fn()
}

/**
 * Fetch once, and treat a missing manifest as a supported state rather than an error: the
 * whole arena has a procedural path, so the game runs with no assets at all.
 */
export function startManifestLoad(): void {
  if (started) return
  started = true
  fetch(`${import.meta.env.BASE_URL}assets/manifest.json`)
    .then((res) => (res.ok ? (res.json() as Promise<Manifest>) : Promise.reject(new Error(String(res.status)))))
    .then((manifest) => {
      current = { status: 'ready', manifest: normalise(manifest) }
      notify()
    })
    .catch(() => {
      current = { status: 'missing', manifest: EMPTY_MANIFEST }
      notify()
    })
}

function normalise(manifest: Manifest): Manifest {
  return {
    ...EMPTY_MANIFEST,
    ...manifest,
    roles: manifest.roles ?? {},
    props: manifest.props ?? [],
    characters: manifest.characters ?? [],
    unavailable: manifest.unavailable ?? [],
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  startManifestLoad()
  return () => listeners.delete(listener)
}

export function useManifestState(): { status: 'loading' | 'ready' | 'missing'; manifest: Manifest } {
  return useSyncExternalStore(subscribe, () => current, () => current)
}

export function propIndex(manifest: Manifest): Map<string, ManifestProp> {
  return new Map(manifest.props.map((p) => [p.id, p]))
}

export function characterIndex(manifest: Manifest): Map<string, ManifestCharacter> {
  return new Map(manifest.characters.map((c) => [c.id, c]))
}

/** A role may resolve to one prop or a composition; both are surfaced to the arena builder. */
export function resolveRole(manifest: Manifest, role: string): { direct: ManifestProp | null; composed: ManifestProp[] } {
  const byId = propIndex(manifest)
  const entry = manifest.roles[role]
  if (!entry) {
    const direct = byId.get(role) ?? null
    return { direct, composed: [] }
  }
  if (entry.compose?.length) {
    return { direct: null, composed: entry.compose.map((id) => byId.get(id)).filter((p): p is ManifestProp => !!p) }
  }
  const candidates = [entry.id, ...(entry.alternates ?? [])].filter((id): id is string => !!id)
  for (const id of candidates) {
    const found = byId.get(id)
    if (found) return { direct: found, composed: [] }
  }
  return { direct: null, composed: [] }
}

// BASE_URL, not '/': a hosted build is mounted under a project path, where a root-absolute url misses the folder.
export const assetUrl = (file: string): string => `${import.meta.env.BASE_URL}assets/${file.replace(/^\/+/, '')}`
