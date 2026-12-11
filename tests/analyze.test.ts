import { describe, expect, it } from 'vitest'
import {
  contentSet, detectFallacies, detectRebuttalCues, detectStallCues, mentionsAny,
  negationCues, numericDensity, overlapRatio, stem, tokenize, wordCount,
} from '../src/game/judge/analyze'

describe('tokenize and stemming', () => {
  it('drops stopwords and short words', () => {
    const tokens = tokenize('The schools of the district are improving every year')
    expect(tokens).not.toContain('the')
    expect(tokens).not.toContain('are')
    expect(tokens).toContain('schools')
  })

  it('collapses plurals and verb endings onto the same stem', () => {
    expect(stem('emissions')).toBe(stem('emission'))
    expect(stem('policies')).toBe('policy')
    expect(stem('measured')).toBe(stem('measure'))
    expect(stem('reduced')).toBe(stem('reduce'))
  })

  it('treats apostrophes as invisible rather than as word breaks', () => {
    expect(tokenize("the room's mood")).toEqual(['rooms', 'mood'])
  })
})

describe('overlap', () => {
  it('scores a short answer against a long speech on the smaller set', () => {
    const long = contentSet('the board voted twice and then published nothing at all for eleven months')
    const short = contentSet('the board published nothing')
    expect(overlapRatio(short, long)).toBeGreaterThan(0.5)
    expect(overlapRatio(long, short)).toBe(overlapRatio(short, long))
  })

  it('is zero for disjoint or empty text', () => {
    expect(overlapRatio(contentSet('climate treaty'), contentSet('basketball league'))).toBe(0)
    expect(overlapRatio(contentSet(''), contentSet('anything at all'))).toBe(0)
  })
})

describe('fallacy detection', () => {
  const cases: [string, string][] = [
    ['My opponent is inexperienced, so nothing he says can be true.', 'ad-hominem'],
    ['Do this once and within a decade the whole programme is gone. Where does it stop?', 'slippery-slope'],
    ['Either we fund it now or we accept total collapse.', 'false-dilemma'],
    ['Everyone already knows the answer, poll after poll says so.', 'bandwagon'],
    ['What about the last administration? Never mind that, what about them?', 'whataboutism'],
    ['One case is enough to see the pattern, and I saw it happen.', 'hasty-generalisation'],
    ['So they want to abolish the police entirely.', 'strawman'],
    ['Every serious expert I have spoken to agrees with me.', 'appeal-to-authority'],
    ['Before we go further, can we talk about the parking situation?', 'red-herring'],
    ['The rule is right because the rule is the law.', 'circular'],
  ]

  it.each(cases)('names %s', (text, expected) => {
    const types = detectFallacies(text).map((hit) => hit.type)
    expect(types).toContain(expected)
  })

  it('quotes the offending span back from the source text', () => {
    const text = 'My opponent is inexperienced, so nothing he says can be true. The budget is not the issue.'
    const [hit] = detectFallacies(text)
    expect(text).toContain(hit.quote)
    expect(hit.quote).toContain('inexperienced')
    expect(hit.label.length).toBeGreaterThan(0)
  })

  it('reports at most one hit per fallacy type', () => {
    const hits = detectFallacies('Either we do this or we collapse. Also it is either now or never.')
    expect(hits.filter((h) => h.type === 'false-dilemma')).toHaveLength(1)
  })

  it('leaves clean argument alone', () => {
    const text = 'The audit covers 6,400 matched cases across ten years and the effect holds after controls.'
    expect(detectFallacies(text)).toEqual([])
  })
})

describe('cues and counting', () => {
  it('detects rebuttal engagement', () => {
    const cues = detectRebuttalCues('My opponent said the opposite, and to answer that: the data disagrees.')
    expect(cues).toEqual(['my opponent', 'to answer that'])
    expect(detectRebuttalCues('The weather was mild that spring.')).toEqual([])
  })

  it('detects stalling filler', () => {
    expect(detectStallCues('Frankly, as we all know, everyone knows this is kind of obvious.').length).toBeGreaterThanOrEqual(3)
  })

  it('counts negations, which is what the rebuttal axis pays for', () => {
    expect(negationCues('That is not evidence and it never was; the claim fails.')).toBeGreaterThanOrEqual(3)
    expect(negationCues('The figures are sound.')).toBe(0)
  })

  it('saturates numeric density so a number-heavy brief is not a jackpot', () => {
    expect(numericDensity('12 percent, 4,000 cases, 3 years')).toBeGreaterThan(numericDensity('the case is simple and clear'))
    expect(numericDensity('1 2 3 4 5 6 7 8 9 10 11 12')).toBeLessThanOrEqual(1)
  })

  it('matches motion terms on stems, not exact strings', () => {
    expect(mentionsAny('Emissions fell after the mandate.', ['emission', 'grid'])).toEqual(['emission'])
    expect(mentionsAny('nothing related at all', ['emission'])).toEqual([])
  })

  it('counts words the same way the delivery window does', () => {
    // Article and preposition are filler here: the verbosity floor is about content words.
    expect(wordCount('The quick brown fox jumps')).toBe(4)
    expect(wordCount('Quick brown foxes jump high')).toBe(5)
    expect(wordCount('the the the')).toBe(0)
  })
})
