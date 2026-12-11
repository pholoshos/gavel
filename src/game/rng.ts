/** Deterministic, seedable randomness. Same seed => same motion for every player,
 *  which is how daily topics stay shared without a server today and without
 *  trusting a client tomorrow (the server just broadcasts the seed). */

export function hashString(input: string): number {
  let h = 2166136261 >>> 0
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return h >>> 0
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export class Rng {
  private next: () => number

  constructor(seed: string | number) {
    this.next = mulberry32(typeof seed === 'string' ? hashString(seed) : seed)
  }

  float(min = 0, max = 1): number {
    return min + this.next() * (max - min)
  }

  int(min: number, max: number): number {
    return Math.floor(this.float(min, max + 1))
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.min(items.length - 1, Math.floor(this.next() * items.length))]
  }

  /** Selection without replacement; returns fewer items if the pool is short. */
  sample<T>(items: readonly T[], count: number): T[] {
    const pool = [...items]
    const out: T[] = []
    while (out.length < count && pool.length > 0) {
      const idx = Math.min(pool.length - 1, Math.floor(this.next() * pool.length))
      out.push(pool.splice(idx, 1)[0])
    }
    return out
  }

  chance(probability: number): boolean {
    return this.next() < probability
  }
}

/** e.g. "2026-12-11" — the daily seed for shared topics. */
export function todayKey(date = new Date()): string {
  const y = date.getFullYear()
  const m = `${date.getMonth() + 1}`.padStart(2, '0')
  const d = `${date.getDate()}`.padStart(2, '0')
  return `${y}-${m}-${d}`
}
