import type { BuiltArgument, Competitor, EvidenceGrade, FactCard, JudgeFlag, JudgeVerdict, Motion, ScoreCard, Stats, Tone, TurnRecord } from '../types'
import { EVIDENCE_RANK } from '../types'
import { Rng } from '../rng'
import { counterById, factById, styleById } from '../content/cards'
import { BENCH_LINES } from '../content/script'
import { bucketFor } from './buckets'
import type { VenueRules } from '../content/venues'
import {
  contentSet, detectFallacies, detectRebuttalCues, detectStallCues, mentionsAny,
  negationCues, numericDensity, overlapRatio, wordCount, type FallacyHit,
} from './analyze'
import { clamp, type JudgeRequest, type JudgeResolver } from './types'

/**
 * Deterministic referee. Every number below is reproducible from the request, which means
 * replays, unit tests and a future server-authoritative judge all agree with what the
 * client showed the player. The LLM resolver produces the same JudgeVerdict shape, so
 * swapping it in changes the *quality* of the judgement without touching the game loop.
 */

/** Which delivery register the room is currently receptive to. */
const MOOD_AFFINITY: Record<Tone, Partial<Record<Tone, number>>> = {
  measured: { measured: 1.2, academic: 1.12, emotional: 0.82, aggressive: 0.78 },
  emotional: { emotional: 1.3, witty: 1.14, academic: 0.8, empirical: 0.86 },
  empirical: { empirical: 1.28, academic: 1.14, emotional: 0.78, aggressive: 0.9 },
  aggressive: { aggressive: 1.26, witty: 1.12, measured: 0.92, academic: 0.84 },
  witty: { witty: 1.24, emotional: 1.1, academic: 0.82, empirical: 0.9 },
  academic: { academic: 1.26, empirical: 1.14, aggressive: 0.8, emotional: 0.8 },
}

const MOOD_LABEL: Record<Tone, string> = {
  measured: 'cautious', emotional: 'worked up', empirical: 'suspicious of anecdote',
  aggressive: 'hungry for a fight', witty: 'restless', academic: 'pedantic',
}

const MAX_CITED_FACTS = 2
/** A reused card still counts; it just says less the second time. */
const REUSE_DISCOUNT = 0.62
/** A second card corroborates the first; it does not double the file. */
const SECOND_FACT_WEIGHT = 0.6

const GRADE_WEIGHT: Record<EvidenceGrade, number> = {
  anecdote: 0.55, survey: 0.85, study: 1.15, statute: 1.3, consensus: 1.5,
}

const isHard = (grade: EvidenceGrade): boolean => grade === 'study' || grade === 'statute' || grade === 'consensus'

interface AlignmentResult {
  score: number
  covered: string[]
  missing: string[]
  offTopic: boolean
}

function scoreAlignment(
  text: string,
  argument: BuiltArgument,
  motion: Motion,
): AlignmentResult {
  const bag = contentSet(text)
  const topicBag = contentSet(`${motion.title}. ${motion.context}`)

  const covered = mentionsAny(text, motion.keyTerms)
  const want = Math.min(6, motion.keyTerms.length)
  const coverage = clamp(covered.length / want, 0, 1)
  const topicality = clamp(overlapRatio(bag, topicBag) * 1.6, 0, 1)

  // Facts cited through the builder carry their own vocabulary, so a correctly chosen
  // fact is worth real alignment points even if the player's prose is thin.
  const factTerms = argument.factIds.map((id) => factById(id)).filter((f): f is NonNullable<typeof f> => !!f)
  const factAlignment = factTerms.length
    ? factTerms.reduce((sum, f) => sum + clamp(mentionsAny(text, f.terms).length / 3, 0, 1) * (mentionsAny(f.claim, motion.keyTerms).length > 0 ? 1 : 0.55), 0) / factTerms.length
    : 0

  const raw = 100 * (0.44 * coverage + 0.24 * topicality + 0.32 * factAlignment)
  // Free text with no engagement with the motion at all is the case the chair reacts to.
  const offTopic = covered.length === 0 && topicality < 0.12
  return {
    score: clamp(Math.round(offTopic ? raw * 0.4 : raw)),
    covered,
    missing: motion.keyTerms.filter((k) => !covered.includes(k)).slice(0, 3),
    offTopic,
  }
}

interface ValidityResult {
  score: number
  notes: string[]
  flags: JudgeFlag[]
  weightedEvidence: number
}

function scoreValidity(
  argument: BuiltArgument,
  author: Competitor,
  rules: VenueRules,
  usedFacts: string[],
  motion: Motion,
): ValidityResult {
  const notes: string[] = []
  const flags: JudgeFlag[] = []
  let played = 0
  let cited = 0

  const citedFacts = argument.factIds.slice(0, MAX_CITED_FACTS).map((id) => factById(id)).filter((f): f is NonNullable<typeof f> => !!f)
  const hasPairConflict = citedFacts.some((a) => a.contradicts?.some((b) => citedFacts.some((c) => c.id === b)))
  if (hasPairConflict) {
    flags.push('self-contradiction')
    notes.push('Two cards in the briefcase contradict each other and the judge noticed.')
  }

  /**
   * Evidence is graded against the strongest card in the briefcase, not against an absolute
   * scale. That keeps a classroom exchange worth the same streak points as a summit exchange,
   * and it makes briefcase depth the thing being rewarded. The ceiling deliberately includes
   * cards already entered: grading only against the unused remainder would let repeating your
   * best card raise the score by lowering the bar it is measured on.
   */
  const carried = author.loadout.factIds.map((id) => factById(id)).filter((f): f is NonNullable<typeof f> => !!f)
  const cleanValue = (fact: FactCard): number => {
    let value = fact.strength * GRADE_WEIGHT[fact.grade]
    if (isHard(fact.grade)) value *= rules.dataWeight
    if (fact.domains.some((d) => motion.domains.includes(d))) value *= 1.2
    return value
  }
  const ceiling = carried.length ? Math.max(...carried.map(cleanValue)) : 8

  let entered = 0
  for (const fact of citedFacts) {
    cited++
    if (!author.loadout.factIds.includes(fact.id)) {
      // Never studied, so never entered: a phantom card lends its grade to nobody.
      flags.push('unequipped-fact')
      notes.push(`${fact.name} is not in the briefcase, so it carries no weight.`)
      continue
    }
    entered++
    let value = cleanValue(fact)
    if (usedFacts.includes(fact.id)) {
      flags.push('reused-fact')
      // Research Speed is what keeps a long chamber fed: the file gets re-read, not repeated,
      // so the discount shrinks as the stat climbs without ever letting a repeat read as new.
      value *= Math.min(0.9, REUSE_DISCOUNT + author.stats.research * 0.02)
      notes.push(`${fact.name} was already entered. Repetition reads as a thin file.`)
    }
    if (rules.minGrade && EVIDENCE_RANK[fact.grade] < EVIDENCE_RANK[rules.minGrade]) {
      flags.push('inadmissible')
      value *= 0.3
      notes.push(`${fact.name} is ${fact.grade}-grade. This venue wants ${rules.minGrade} or better.`)
    }
    // The first entered card carries the turn; the second corroborates it at partial weight.
    played += entered === 1 ? value : value * 0.6
  }

  const onTopic = mentionsAny(argument.text, motion.keyTerms).length > 0
  if (cited > 1 && !onTopic && !citedFacts.some((f) => mentionsAny(f.claim, motion.keyTerms).length > 0)) played *= 0.9

  let score = cited === 0
    // An argument with no fact behind it is assertion: worth something, worth little.
    ? clamp(Math.round(wordCount(argument.text) > 40 ? 22 : 12))
    : clamp(Math.round((played / (ceiling * (1 + SECOND_FACT_WEIGHT))) * 100))
  if (flags.includes('self-contradiction')) score = Math.round(score * 0.62)

  return { score, notes, flags, weightedEvidence: played }
}

interface RebuttalResult {
  score: number
  counteredFallacy: FallacyHit | null
  usedCounterId: string | null
  notes: string[]
  flags: JudgeFlag[]
}

function scoreRebuttal(argument: BuiltArgument, author: Competitor, rivalLast: TurnRecord | null): RebuttalResult {
  const notes: string[] = []
  const flags: JudgeFlag[] = []
  if (!rivalLast) {
    return { score: 30, counteredFallacy: null, usedCounterId: null, notes: ['Opening speech: nothing to rebut yet.'], flags }
  }

  const own = contentSet(argument.text)
  const theirs = contentSet(rivalLast.argument.text)
  const engagement = clamp(overlapRatio(own, theirs) * 2.1, 0, 1)
  const cues = detectRebuttalCues(argument.text)
  const negation = Math.min(3, negationCues(argument.text))

  let score = 14 + engagement * 34 + Math.min(2, cues.length) * 12 + negation * 4

  // The bait-and-counter path: only pays if a counter card was actually equipped and
  // the opponent really did commit that fallacy in the previous turn.
  const rivalFallacies = rivalLast.verdict.fallacies
  let countered: FallacyHit | null = null
  let usedCounterId: string | null = null
  if (rivalFallacies.length > 0) {
    for (const id of author.loadout.counterIds) {
      const card = counterById(id)
      if (!card) continue
      const hit = rivalLast.verdict.fallacies.find((f) => card.counters.includes(f))
      if (hit) {
        countered = { type: hit, label: card.name, quote: rivalLast.argument.headline }
        usedCounterId = id
        score += 34
        flags.push('countered')
        notes.push(`${card.name} answers the ${hit.replace(/-/g, ' ')} in the last speech.`)
        break
      }
    }
  }

  if (argument.intent === 'rebut' || argument.intent === 'counter' || argument.intent === 'objection') score += 8
  if (cues.length === 0 && engagement < 0.12) {
    score -= 18
    notes.push('The other side is still standing on the last point and nobody answered it.')
  }
  if (score >= 74) flags.push('strong-rebuttal')

  return { score: clamp(Math.round(score)), counteredFallacy: countered, usedCounterId, notes, flags }
}

interface DeliveryResult {
  score: number
  notes: string[]
  moodMult: number
  styleCrowd: number
  styleLogic: number
  styleComposure: number
  flags: JudgeFlag[]
}

function scoreDelivery(argument: BuiltArgument, author: Competitor, stats: Stats, mood: Tone, rules: VenueRules, timeUsed: number, clockLimit: number): DeliveryResult {
  const notes: string[] = []
  const flags: JudgeFlag[] = []
  const words = wordCount(argument.text)

  let base = 42
  if (words >= 40 && words <= 130) base += 22
  else if (words < 22) base -= 16
  else if (words > 190) base -= 14

  const moodMult = MOOD_AFFINITY[mood][argument.tone] ?? 0.92
  base += (moodMult - 1) * 58
  if (moodMult >= 1.1) notes.push(`The room is ${MOOD_LABEL[mood]} and ${argument.tone} delivery is landing.`)
  else if (moodMult <= 0.86) notes.push(`The room is ${MOOD_LABEL[mood]}; ${argument.tone} is working against you.`)

  const figures = numericDensity(argument.text)
  base += figures * (rules.dataWeight >= 1.3 ? 16 : 9)

  const stalls = detectStallCues(argument.text)
  if (stalls.length >= 2) {
    base -= 12
    flags.push('stalling')
    notes.push('Filler phrases with no claim underneath them.')
  }
  if (timeUsed >= clockLimit - 0.5) {
    base -= 14
    flags.push('stalling')
    notes.push('Cut off mid-sentence by the clock.')
  }

  base += Math.min(20, stats.charisma * 2)

  let styleCrowd = 1
  let styleLogic = 1
  let styleComposure = 1
  const equipped = author.loadout.styleIds.map((id) => styleById(id)).filter((s): s is NonNullable<typeof s> => !!s)
  const active = equipped.find((s) => s.tone === argument.tone) ?? equipped[0]
  if (active) {
    styleCrowd *= active.modifiers.crowd ?? 1
    styleLogic *= active.modifiers.logic ?? 1
    styleComposure *= active.modifiers.composure ?? 1
    if (active.signature) notes.push(`${active.name}: ${active.signature}`)
  }

  return { score: clamp(Math.round(base)), notes, moodMult, styleCrowd, styleLogic, styleComposure, flags }
}

/**
 * The ruling the room hears. Every verdict collapses into one bucket and the bucket is the address
 * of a written line, so the bench answers the speech rather than generating a summary of it — and
 * the same turn always earns the same sentence, in the same recorded voice.
 */
function commentFor(scores: ScoreCard, flags: JudgeFlag[], rng: Rng): string {
  return rng.pick(BENCH_LINES[bucketFor(scores, flags)])
}

function coachingFor(scores: ScoreCard, result: { offTopic: boolean; fallacies: FallacyHit[]; missing: string[] }): string {
  if (result.offTopic) return `Use the motion's own words: ${result.missing.join(', ')}.`
  if (result.fallacies.length) return `Equip a counter for ${result.fallacies.map((f) => f.label.toLowerCase()).join(' / ')} — or stop using it yourself.`
  if (scores.validity < 45) return 'Cite an equipped fact. Assertion without a briefcase card scores almost nothing.'
  if (scores.rebuttal < 45) return 'Quote their last line before you destroy it. Rebuttal is where points are cheapest.'
  if (scores.delivery < 45) return 'Match the room mood shown above the meter. Length matters too: 40–130 words.'
  if (scores.alignment < 55) return 'Tie the fact back to the motion in the last sentence, using the motion\'s words.'
  return 'Strong turn. Bank it and force them to answer.'
}

export function scoreArgument(request: JudgeRequest): JudgeVerdict {
  const { motion, rules, author, argument, rivalLast, usedFacts, mood, timeUsed } = request
  const rng = new Rng(`${request.rngSeed}:${argument.id}`)
  const text = argument.text.trim()

  const alignment = scoreAlignment(text, argument, motion)
  const validity = scoreValidity(argument, author, rules, usedFacts, motion)
  const rebuttal = scoreRebuttal(argument, author, rivalLast)
  const delivery = scoreDelivery(argument, author, author.stats, mood, rules, timeUsed, rules.turnSeconds)

  const fallacies = detectFallacies(text)
  const flags = new Set<JudgeFlag>([...validity.flags, ...rebuttal.flags, ...delivery.flags])
  if (fallacies.length) flags.add('fallacy')
  if (alignment.offTopic) flags.add('off-topic')
  if (rebuttal.counteredFallacy) flags.add('countered')
  if (argument.intent === 'objection') flags.add('interrupted')
  if (delivery.score >= 78) flags.add('crowd-pleaser')

  const scores: ScoreCard = {
    alignment: alignment.score,
    validity: validity.score,
    rebuttal: rebuttal.score,
    delivery: clamp(Math.round(delivery.score * (fallacies.length ? 0.72 : 1))),
  }

  // Evidence damage: what the bench formally enters into the record.
  const logicAmp = 1 + author.stats.logic * 0.035
  const rawEvidence = scores.validity * 0.5 + scores.rebuttal * 0.28 + scores.alignment * 0.22
  let evidence = (rawEvidence / 5.4) * logicAmp * delivery.styleLogic
  if (alignment.offTopic) evidence *= 0.15
  if (fallacies.length) evidence *= Math.max(0.35, 1 - fallacies.length * 0.28)
  if (argument.intent === 'closing') evidence *= 1.25
  evidence = Math.round(evidence)

  // Crowd: delivery-led, amplified by venues where the room decides.
  const bias = (scores.delivery - 52) / 48
  let crowdSwing = bias * 13 * rules.crowdWeight * delivery.styleCrowd
  if (flags.has('crowd-pleaser')) crowdSwing += 4 * rules.crowdWeight
  if (fallacies.length) crowdSwing -= 5
  if (alignment.offTopic) crowdSwing -= 6
  if (rebuttal.counteredFallacy) crowdSwing += 6
  crowdSwing = Math.round(crowdSwing)

  let selfComposure = 0
  if (fallacies.length) selfComposure -= 6 + (fallacies.length - 1) * 4
  if (alignment.offTopic) selfComposure -= 8
  if (flags.has('stalling')) selfComposure -= 5
  if (flags.has('strong-rebuttal')) selfComposure += 4
  selfComposure = Math.round(selfComposure * delivery.styleComposure)

  let rivalComposure = 0
  if (rebuttal.counteredFallacy && rebuttal.usedCounterId) {
    const card = counterById(rebuttal.usedCounterId)
    if (card) rivalComposure += card.power * (1 + author.stats.logic * 0.02)
  }
  if (flags.has('strong-rebuttal')) rivalComposure += 5
  if (Math.abs(crowdSwing) >= 10) rivalComposure += 3
  if (evidence >= 16) rivalComposure += 4
  // Charisma pressure: a polished speaker simply makes the other side sweat.
  rivalComposure += author.stats.charisma * 0.35
  rivalComposure = Math.round(rivalComposure)

  const notes: string[] = [...validity.notes, ...rebuttal.notes, ...delivery.notes]

  return {
    scores,
    evidence,
    crowdSwing,
    selfComposure,
    rivalComposure,
    fallacies: fallacies.map((f) => f.type),
    flags: [...flags],
    comment: commentFor(scores, [...flags], rng),
    coaching: coachingFor(scores, { offTopic: alignment.offTopic, fallacies, missing: alignment.missing }),
    notes,
  }
}

export const heuristicJudge: JudgeResolver = {
  id: 'heuristic',
  label: 'Local bench',
  score: (request) => Promise.resolve(scoreArgument(request)),
}

/** Exposed for tests: how much a turn can move the room. */
export function moodLabel(mood: Tone): string {
  return MOOD_LABEL[mood]
}

export function affinityFor(mood: Tone, tone: Tone): number {
  return MOOD_AFFINITY[mood][tone] ?? 0.9
}
