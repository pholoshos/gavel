import { describe, expect, it } from 'vitest'
import { Rng, hashString, mulberry32, todayKey } from '../src/game/rng'

describe('rng', () => {
  it('hashes strings into a stable 32-bit space', () => {
    expect(hashString('2026-12-11:tier1')).toBe(hashString('2026-12-11:tier1'))
    expect(hashString('2026-12-11:tier1')).not.toBe(hashString('2026-12-12:tier1'))
    expect(hashString('anything')).toBeGreaterThanOrEqual(0)
    expect(hashString('anything')).toBeLessThanOrEqual(0xffffffff)
  })

  it('produces floats in range and reproducible sequences', () => {
    const a = mulberry32(hashString('seed'))
    const b = mulberry32(hashString('seed'))
    for (let i = 0; i < 50; i++) {
      const value = a()
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(1)
      expect(value).toBe(b())
    }
  })

  it('is the same stream for the same seed and a different stream for a different one', () => {
    const draw = (seed: string) => Array.from({ length: 8 }, (_, i) => new Rng(`${seed}:${i}`).float())
    expect(draw('match')).toEqual(draw('match'))
    expect(draw('match')).not.toEqual(draw('other'))
  })

  it('keeps int inside the inclusive bounds', () => {
    const rng = new Rng('bounds')
    for (let i = 0; i < 500; i++) {
      const value = rng.int(3, 7)
      expect(value).toBeGreaterThanOrEqual(3)
      expect(value).toBeLessThanOrEqual(7)
    }
  })

  it('samples without replacement and clamps an over-large request', () => {
    const rng = new Rng('sample')
    const picked = rng.sample(['a', 'b', 'c', 'd', 'e'], 3)
    expect(picked).toHaveLength(3)
    expect(new Set(picked).size).toBe(3)
    expect(rng.sample(['a', 'b'], 5)).toHaveLength(2)
  })

  it('uses today as the shared daily seed key', () => {
    expect(todayKey()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})
