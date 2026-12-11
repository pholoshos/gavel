import { useMemo, type ReactElement } from 'react'
import type { ThreeElements } from '@react-three/fiber'

/**
 * Two jobs: stand-ins when a pack has no model (gavel, microphone, clock, whiteboard and
 * flag are confirmed absent from every CC0 pack sourced), and the low-poly look the whole
 * arena is calibrated against so GLTF props and hand-built props read as one art set.
 *
 * Sizes are in metres, derived from the manifest's 2.0 m/unit convention.
 */

type Vec3 = [number, number, number]

type ShapeProps = ThreeElements['group'] & { color?: string; castShadow?: boolean }

const SHADOW = { castShadow: true, receiveShadow: true } as const

function Mat({ color, roughness = 0.82, metalness = 0.02, emissive }: { color: string; roughness?: number; metalness?: number; emissive?: string }) {
  return <meshStandardMaterial color={color} roughness={roughness} metalness={metalness} emissive={emissive ?? '#000000'} emissiveIntensity={emissive ? 0.5 : 0} flatShading />
}

function Box({ size, color, position = [0, 0, 0], rotation, roughness, emissive }: { size: Vec3; color: string; position?: Vec3; rotation?: Vec3; roughness?: number; emissive?: string }) {
  return (
    <mesh position={position} rotation={rotation} {...SHADOW}>
      <boxGeometry args={size} />
      <Mat color={color} roughness={roughness} emissive={emissive} />
    </mesh>
  )
}

function Cyl({ r, h, color, position = [0, 0, 0], rotation, segments = 10 }: { r: number; h: number; color: string; position?: Vec3; rotation?: Vec3; segments?: number }) {
  return (
    <mesh position={position} rotation={rotation} {...SHADOW}>
      <cylinderGeometry args={[r, r, h, segments]} />
      <Mat color={color} />
    </mesh>
  )
}

export function Floor({ size = [14, 0.16, 12] as Vec3, color = '#8d6b4f', ...rest }: ShapeProps & { size?: Vec3 }) {
  return (
    <group {...rest}>
      <mesh position={[0, -0.08, 0]} receiveShadow>
        <boxGeometry args={size} />
        <Mat color={color} roughness={0.9} />
      </mesh>
    </group>
  )
}

export function Wall({ width = 12, height = 2.4, thickness = 0.18, color = '#dcd6c8', panelColor, ...rest }: ShapeProps & { width?: number; height?: number; thickness?: number; panelColor?: string }) {
  return (
    <group {...rest}>
      <Box size={[width, height, thickness]} color={color} position={[0, height / 2, 0]} />
      {panelColor ? <Box size={[width, height * 0.22, thickness * 1.1]} color={panelColor} position={[0, height * 0.12, 0]} /> : null}
      {panelColor ? <Box size={[width, 0.1, thickness * 1.3]} color={panelColor} position={[0, height, 0]} /> : null}
    </group>
  )
}

export function Window({ width = 1.7, height = 1.25, frame = '#4b5563', glass = '#bcd7ef', ...rest }: ShapeProps & { width?: number; height?: number; frame?: string; glass?: string }) {
  return (
    <group {...rest}>
      <Box size={[width + 0.14, height + 0.14, 0.1]} color={frame} />
      <mesh>
        <planeGeometry args={[width, height]} />
        <meshStandardMaterial color={glass} roughness={0.15} metalness={0.1} emissive={glass} emissiveIntensity={0.35} transparent opacity={0.85} />
      </mesh>
      <Box size={[0.06, height, 0.12]} color={frame} />
      <Box size={[width, 0.06, 0.12]} color={frame} />
    </group>
  )
}

/** Lectern. Used directly for the podium role, which has no true CC0 model. */
export function Lectern({ body = '#6b4a33', trim = '#c8a76a', height = 1.18, ...rest }: ShapeProps & { body?: string; trim?: string; height?: number }) {
  return (
    <group {...rest}>
      <Box size={[0.62, height, 0.44]} color={body} position={[0, height / 2, 0]} />
      <Box size={[0.72, 0.09, 0.52]} color={trim} position={[0, height * 0.78, 0.02]} rotation={[-0.28, 0, 0]} />
      <Box size={[0.58, 0.1, 0.36]} color={body} position={[0, 0.05, 0]} />
      <Microphone position={[0.12, height * 0.86, 0.1]} />
    </group>
  )
}

export function Microphone({ color = '#22262e', ...rest }: ShapeProps & { color?: string }) {
  return (
    <group {...rest}>
      <Cyl r={0.05} h={0.02} color={color} />
      <Cyl r={0.011} h={0.34} color={color} position={[0, 0.17, 0]} rotation={[0.18, 0, 0]} />
      <mesh position={[0.03, 0.36, 0]} {...SHADOW}>
        <sphereGeometry args={[0.042, 10, 8]} />
        <Mat color="#3a4048" roughness={0.5} />
      </mesh>
    </group>
  )
}

export function Gavel({ wood = '#7a4a2b', ...rest }: ShapeProps & { wood?: string }) {
  return (
    <group {...rest}>
      <Cyl r={0.035} h={0.2} color={wood} rotation={[0, 0, Math.PI / 2]} />
      <Cyl r={0.02} h={0.14} color={wood} position={[0.14, -0.02, 0]} rotation={[Math.PI / 2.4, 0, 0]} />
      <Box size={[0.16, 0.04, 0.1]} color="#c8a76a" position={[-0.16, -0.06, 0]} />
    </group>
  )
}

export function WallClock({ face = '#f3f0e6', rim = '#2c2f36', ...rest }: ShapeProps & { face?: string; rim?: string }) {
  const hands = useMemo(() => {
    const now = new Date()
    const hour = ((now.getHours() % 12) / 12) * Math.PI * 2
    const minute = (now.getMinutes() / 60) * Math.PI * 2
    return { hour, minute }
  }, [])
  return (
    <group {...rest}>
      <mesh rotation={[Math.PI / 2, 0, 0]} {...SHADOW}>
        <cylinderGeometry args={[0.17, 0.17, 0.05, 16]} />
        <Mat color={rim} />
      </mesh>
      <mesh position={[0, 0, 0.028]} rotation={[0, 0, -hands.minute]}>
        <planeGeometry args={[0.014, 0.13]} />
        <meshBasicMaterial color="#141821" />
      </mesh>
      <mesh position={[0, 0, 0.026]} rotation={[0, 0, -hands.hour]}>
        <planeGeometry args={[0.02, 0.085]} />
        <meshBasicMaterial color="#141821" />
      </mesh>
    </group>
  )
}

export function Whiteboard({ width = 2.4, height = 1.25, board = '#f7f8f4', frame = '#8d97a6', ...rest }: ShapeProps & { width?: number; height?: number; board?: string; frame?: string }) {
  return (
    <group {...rest}>
      <Box size={[width + 0.1, height + 0.1, 0.06]} color={frame} />
      <mesh position={[0, 0, 0.04]}>
        <planeGeometry args={[width, height]} />
        <meshStandardMaterial color={board} roughness={0.4} />
      </mesh>
      <Box size={[width * 0.55, 0.035, 0.05]} color="#d94f3d" position={[-width * 0.12, height * 0.24, 0.05]} rotation={[0, 0, 0.04]} />
      <Box size={[width * 0.34, 0.035, 0.05]} color="#2f6b57" position={[width * 0.18, height * 0.1, 0.05]} rotation={[0, 0, -0.03]} />
      <Box size={[width * 0.44, 0.035, 0.05]} color="#4a5568" position={[-width * 0.05, -height * 0.06, 0.05]} />
    </group>
  )
}

export function Flag({ pole = '#c8a76a', cloth = '#8b1e3f', ...rest }: ShapeProps & { pole?: string; cloth?: string }) {
  return (
    <group {...rest}>
      <Cyl r={0.03} h={2.3} color={pole} position={[0, 1.15, 0]} />
      <mesh position={[0.36, 1.95, 0]} rotation={[0, 0, -0.06]} {...SHADOW}>
        <boxGeometry args={[0.7, 0.46, 0.02]} />
        <Mat color={cloth} />
      </mesh>
      <mesh position={[0, 2.34, 0]}>
        <sphereGeometry args={[0.055, 8, 8]} />
        <Mat color="#e0c07a" metalness={0.5} roughness={0.35} />
      </mesh>
    </group>
  )
}

export function Bench({ length = 3.2, height = 1.05, wood = '#5a3b28', trim = '#c8a76a', ...rest }: ShapeProps & { length?: number; height?: number; wood?: string; trim?: string }) {
  return (
    <group {...rest}>
      <Box size={[length, height * 0.62, 0.6]} color={wood} position={[0, height * 0.31, 0]} />
      <Box size={[length, height * 0.5, 0.16]} color={wood} position={[0, height * 0.8, -0.28]} />
      <Box size={[length + 0.12, 0.1, 0.78]} color={trim} position={[0, height * 0.63, 0.02]} />
      <Box size={[0.16, height * 0.66, 0.16]} color={wood} position={[-length / 2 + 0.1, height * 0.33, 0.2]} />
      <Box size={[0.16, height * 0.66, 0.16]} color={wood} position={[length / 2 - 0.1, height * 0.33, 0.2]} />
    </group>
  )
}

export function StudentDesk({ top = '#c9a06a', legs = '#4b5563', ...rest }: ShapeProps & { top?: string; legs?: string }) {
  return (
    <group {...rest}>
      <Box size={[0.62, 0.05, 0.44]} color={top} position={[0, 0.74, 0]} />
      <Box size={[0.58, 0.12, 0.05]} color={top} position={[0, 0.6, -0.2]} />
      <Cyl r={0.022} h={0.72} color={legs} position={[-0.26, 0.36, -0.17]} />
      <Cyl r={0.022} h={0.72} color={legs} position={[0.26, 0.36, -0.17]} />
      <Cyl r={0.022} h={0.72} color={legs} position={[-0.26, 0.36, 0.17]} />
      <Cyl r={0.022} h={0.72} color={legs} position={[0.26, 0.36, 0.17]} />
    </group>
  )
}

export function Chair({ seat = '#4b5563', legs = '#2c2f36', ...rest }: ShapeProps & { seat?: string; legs?: string }) {
  return (
    <group {...rest}>
      <Box size={[0.42, 0.06, 0.42]} color={seat} position={[0, 0.44, 0]} />
      <Box size={[0.42, 0.46, 0.06]} color={seat} position={[0, 0.7, -0.19]} rotation={[-0.06, 0, 0]} />
      <Cyl r={0.02} h={0.44} color={legs} position={[-0.17, 0.22, -0.17]} />
      <Cyl r={0.02} h={0.44} color={legs} position={[0.17, 0.22, -0.17]} />
      <Cyl r={0.02} h={0.44} color={legs} position={[-0.17, 0.22, 0.17]} />
      <Cyl r={0.02} h={0.44} color={legs} position={[0.17, 0.22, 0.17]} />
    </group>
  )
}

export function Riser({ width = 4, depth = 1.1, height = 0.4, steps = 3, color = '#9aa5b5', ...rest }: ShapeProps & { width?: number; depth?: number; height?: number; steps?: number }) {
  const treads = useMemo(() => Array.from({ length: steps }, (_, i) => i), [steps])
  return (
    <group {...rest}>
      {treads.map((i) => (
        <Box key={i} size={[width, (height * (i + 1)) / steps, depth * ((steps - i) / steps)]} color={color} position={[0, (height * (i + 1)) / steps / 2, -(depth * (i / steps)) / 1.4]} />
      ))}
    </group>
  )
}

export function Column({ height = 2.6, color = '#e6e1d4', ...rest }: ShapeProps & { height?: number; color?: string }) {
  return (
    <group {...rest}>
      <Box size={[0.5, 0.16, 0.5]} color={color} position={[0, 0.08, 0]} />
      <Cyl r={0.16} h={height - 0.34} color={color} position={[0, height / 2, 0]} segments={8} />
      <Box size={[0.46, 0.18, 0.46]} color={color} position={[0, height - 0.09, 0]} />
    </group>
  )
}

export function Bookshelf({ width = 1.1, height = 1.9, color = '#6b4a33', ...rest }: ShapeProps & { width?: number; height?: number; color?: string }) {
  const spines = useMemo(() => ['#8b1e3f', '#2f6b57', '#c9a227', '#4a5568', '#5a3b28', '#7fd8ff'], [])
  return (
    <group {...rest}>
      <Box size={[width, height, 0.32]} color={color} position={[0, height / 2, -0.02]} />
      {[0.28, 0.68, 1.08, 1.48].map((y, i) => (
        <group key={y}>
          <Box size={[width * 0.9, 0.04, 0.3]} color={color} position={[0, y, 0.02]} />
          {Array.from({ length: 5 }, (_, k) => (
            <Box
              key={k}
              size={[0.08 + ((i + k) % 3) * 0.02, 0.24 + ((k % 2) * 0.05), 0.2]}
              color={spines[(i * 5 + k) % spines.length]}
              position={[-width * 0.3 + k * 0.15, y + 0.15, 0.04]}
            />
          ))}
        </group>
      ))}
    </group>
  )
}

export function Plant({ pot = '#8b5e3c', leaves = '#3f8f6d', ...rest }: ShapeProps & { pot?: string; leaves?: string }) {
  return (
    <group {...rest}>
      <Cyl r={0.16} h={0.28} color={pot} position={[0, 0.14, 0]} segments={8} />
      <mesh position={[0, 0.52, 0]} {...SHADOW}>
        <icosahedronGeometry args={[0.26, 0]} />
        <Mat color={leaves} />
      </mesh>
      <mesh position={[0.12, 0.72, 0.04]} {...SHADOW}>
        <icosahedronGeometry args={[0.17, 0]} />
        <Mat color={leaves} />
      </mesh>
    </group>
  )
}

/** Flat-shaded humanoid used before the manifest resolves, and as the permanent fallback. */
export function BlockPerson({
  body = '#2f3f5c',
  skin = '#c98f6a',
  trim = '#e2e8f0',
  seated = false,
  gesture = 0,
  ...rest
}: ShapeProps & { body?: string; skin?: string; trim?: string; seated?: boolean; gesture?: number }) {
  const legH = seated ? 0.42 : 0.78
  return (
    <group {...rest}>
      <Cyl r={0.055} h={legH} color="#2a3038" position={[-0.1, legH / 2, seated ? 0.08 : 0]} rotation={seated ? [-Math.PI / 2.6, 0, 0] : [0, 0, 0]} />
      <Cyl r={0.055} h={legH} color="#2a3038" position={[0.1, legH / 2, seated ? 0.08 : 0]} rotation={seated ? [-Math.PI / 2.6, 0, 0] : [0, 0, 0]} />
      <Box size={[0.4, 0.52, 0.24]} color={body} position={[0, legH + 0.26, 0]} />
      <Box size={[0.12, 0.16, 0.14]} color={trim} position={[0, legH + 0.44, 0.12]} />
      <mesh position={[0, legH + 0.68, 0]} {...SHADOW}>
        <icosahedronGeometry args={[0.15, 1]} />
        <Mat color={skin} roughness={0.7} />
      </mesh>
      <group position={[-0.24, legH + 0.46, 0]} rotation={[0, 0, 0.2 + gesture * 1.2]}>
        <Box size={[0.1, 0.4, 0.1]} color={body} position={[0, -0.16, 0]} />
      </group>
      <group position={[0.24, legH + 0.46, 0]} rotation={[0, 0, -0.2 - gesture * 0.4]}>
        <Box size={[0.1, 0.4, 0.1]} color={body} position={[0, -0.16, 0]} />
      </group>
    </group>
  )
}

export const PROCEDURAL_FOR: Record<string, (props: ShapeProps) => ReactElement> = {
  podium: (p) => <Lectern {...p} />,
  'judge-bench': (p) => <Bench {...p} />,
  'witness-stand': (p) => (
    <group {...p}>
      <Chair />
      <Box size={[1.1, 0.9, 0.1]} color="#5a3b28" position={[0, 0.45, 0.55]} />
    </group>
  ),
  'student-desk': (p) => <StudentDesk {...p} />,
  'lecture-desk': (p) => <Lectern height={0.9} {...p} />,
  chair: (p) => <Chair {...p} />,
  'audience-chair': (p) => <Chair {...p} />,
  'audience-riser': (p) => <Riser {...p} />,
  bookshelf: (p) => <Bookshelf {...p} />,
  flag: (p) => <Flag {...p} />,
  clock: (p) => <WallClock {...p} />,
  gavel: (p) => <Gavel {...p} />,
  microphone: (p) => <Microphone {...p} />,
  whiteboard: (p) => <Whiteboard {...p} />,
  column: (p) => <Column {...p} />,
  plant: (p) => <Plant {...p} />,
}
