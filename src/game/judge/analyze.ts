import type { FallacyType } from '../types'
import { REBUTTAL_CUES, STALL_CUES } from '../content/rhetoric'

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'if', 'then', 'than', 'that', 'this', 'these', 'those', 'of', 'to', 'in',
  'on', 'for', 'with', 'without', 'by', 'as', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'it', 'its',
  'we', 'you', 'they', 'i', 'he', 'she', 'their', 'our', 'your', 'my', 'not', 'no', 'so', 'do', 'does', 'did',
  'have', 'has', 'had', 'will', 'would', 'could', 'should', 'can', 'may', 'might', 'must', 'at', 'from', 'up',
  'out', 'about', 'into', 'over', 'after', 'before', 'again', 'more', 'most', 'much', 'many', 'some', 'any',
  'just', 'very', 'really', 'actually', 'here', 'there', 'which', 'who', 'whom', 'whose', 'what', 'when', 'how',
])

/** Deliberately crude: suffix stripping, not a real stemmer. It only needs to make
 *  "emissions" and "emission" collide, and it does that without a 2MB dictionary. */
export function stem(word: string): string {
  let w = word
  if (w.length > 5 && w.endsWith('ies')) w = `${w.slice(0, -3)}y`
  else if (w.length > 4 && (w.endsWith('ations') || w.endsWith('ation'))) w = w.slice(0, -4)
  else if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3)
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2)
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1)
  // "measure"/"measured" only collide once the base form sheds the same trailing e that the
  // -ed strip left behind. Costs a few harmless collisions ("rate"/"rat"), buys the register
  // words this game is full of: reduced, valued, issued, stated, ensured.
  if (w.length > 4 && w.endsWith('e')) w = w.slice(0, -1)
  return w
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, '')
    .split(/[^a-z0-9%$.-]+/)
    .map((raw) => raw.replace(/^[.\-]+|[.\-]+$/g, ''))
    .filter((w) => w.length > 2 && !STOPWORDS.has(w))
}

export function contentSet(text: string): Set<string> {
  return new Set(tokenize(text).map(stem))
}

/** Intersection over the smaller set, so a short sharp answer is not punished for length. */
export function overlapRatio(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0
  let hits = 0
  for (const token of a) if (b.has(token)) hits++
  return hits / Math.min(a.size, b.size)
}

export function sharedTokens(a: Set<string>, b: Set<string>): string[] {
  const out: string[] = []
  for (const token of a) if (b.has(token)) out.push(token)
  return out
}

interface FallacyRule {
  type: FallacyType
  label: string
  patterns: RegExp[]
}

/**
 * Surface-cue detection, not truth detection. A perfect fallacy classifier needs a model;
 * this needs to be good enough that a player can reliably bait an opponent into one and
 * reliably avoid committing one themselves. Every rule quotes the offending span back to
 * the player, which is what makes the penalty feel earned instead of arbitrary.
 */
const FALLACY_RULES: FallacyRule[] = [
  {
    type: 'ad-hominem', label: 'Ad hominem',
    patterns: [
      /\b(i|my opponent|the other side|counsel|they|he|she)\b[^.]{0,48}\b(never|ignorant|inexperienced|hypocrit\w*|clueless|stupid|failed|corrupt|out of (their|my) depth|doesn'?t (know|understand)|has no (idea|standing))\b/i,
      /\blisten to who\b/i,
      /\bwho is (this person|talking)\b/i,
    ],
  },
  {
    type: 'strawman', label: 'Straw man',
    patterns: [
      /\b(so (they|you|my opponent) want[s]? to|what (you|they)'?re (really )?saying is|they want to (scrap|abolish|ban|abandon)\b)/i,
      /\b(entirely|for everyone,? everywhere|forever|total(ly)?)\b[^.]{0,30}\b(collapse|chaos|ruin|end of)\b/i,
    ],
  },
  {
    type: 'slippery-slope', label: 'Slippery slope',
    patterns: [
      /\b(step (two|three|ten)|within (a )?(decade|years)|next you('|’)ll|where does it stop|before long|the slope|slippery)/i,
      /\band then (soon|next|before long)\b/i,
    ],
  },
  {
    type: 'false-dilemma', label: 'False dilemma',
    patterns: [
      /\beither\b[^.]{0,70}\bor\b/i,
      /\b(two doors|no middle|nothing in between|the only (way|option|choice)|it'?s (this|that) or)\b/i,
    ],
  },
  {
    type: 'appeal-to-authority', label: 'Appeal to authority',
    patterns: [
      /\b(every serious (figure|person|expert)|all the experts say|a very well-known|everyone (i|ve) (spoken|talked) to|i('|’)ll take their word|my friend who works)\b/i,
      /\bsaid by someone famous\b/i,
    ],
  },
  {
    type: 'hasty-generalisation', label: 'Hasty generalisation',
    patterns: [
      /\b(one (case|family|person|instance)|three cases|a handful|my own (district|street|branch)|one is enough|the pattern is obvious|i saw it happen)\b/i,
      /\balways\b[^.]{0,24}\beveryone\b/i,
    ],
  },
  {
    type: 'circular', label: 'Circular reasoning',
    patterns: [
      /\b(it is (right|true|correct) because|because it is (the )?(rule|law|case) that|we know it is (failing|broken|wrong) because)\b/i,
      /\b(the rule (is right|is correct) because the rule)\b/i,
    ],
  },
  {
    type: 'red-herring', label: 'Red herring',
    patterns: [
      /\b(can we talk about|what really matters here|before we go further|while we are on the subject|that reminds me)\b/i,
    ],
  },
  {
    type: 'whataboutism', label: 'Whataboutism',
    patterns: [
      /\b(what about (the last|their|your|the other)|and who is auditing|never mind that, what about)\b/i,
    ],
  },
  {
    type: 'bandwagon', label: 'Appeal to popularity',
    patterns: [
      /\b(everyone already knows|poll after poll|the room already|everybody wants|popular opinion|the majority already (know|decided))\b/i,
    ],
  },
]

export interface FallacyHit {
  type: FallacyType
  label: string
  quote: string
}

export function detectFallacies(text: string): FallacyHit[] {
  const hits: FallacyHit[] = []
  const seen = new Set<FallacyType>()
  for (const rule of FALLACY_RULES) {
    if (seen.has(rule.type)) continue
    for (const pattern of rule.patterns) {
      const match = text.match(pattern)
      if (match) {
        seen.add(rule.type)
        hits.push({ type: rule.type, label: rule.label, quote: clip(text, match.index ?? 0) })
        break
      }
    }
  }
  return hits
}

/** A sentence-length window around the match so the UI can highlight the exact phrase. */
function clip(text: string, index: number): string {
  const start = Math.max(0, text.lastIndexOf('.', Math.max(0, index - 1)) + 1)
  const endAt = text.indexOf('.', index)
  const end = endAt === -1 ? text.length : endAt + 1
  return text.slice(start, end).trim()
}

export function detectRebuttalCues(text: string): string[] {
  const lower = text.toLowerCase()
  return REBUTTAL_CUES.filter((cue) => lower.includes(cue))
}

export function detectStallCues(text: string): string[] {
  const lower = text.toLowerCase()
  return STALL_CUES.filter((cue) => lower.includes(cue))
}

/** Numbers read as evidence effort: "12,000", "9 points", "62 percent", "0.3 standard deviations". */
export function numericDensity(text: string): number {
  const figures = text.match(/\b\d[\d,.]*\b/g) ?? []
  const words = Math.max(1, tokenize(text).length)
  return Math.min(1, figures.length / Math.max(3, words / 12))
}

export function wordCount(text: string): number {
  return tokenize(text).length
}

export function mentionsAny(text: string, terms: string[]): string[] {
  const bag = contentSet(text)
  return terms.filter((term) => bag.has(stem(term)))
}

export function negationCues(text: string): number {
  const matches = text.toLowerCase().match(/\b(not|never|no\b|cannot|can'?t|wrong|fails|refuse|reject|incorrect|unsupport\w*)\b/g)
  return matches ? matches.length : 0
}
