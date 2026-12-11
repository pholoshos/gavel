import type { AvatarConfig, BuiltArgument, FallacyType, Loadout, MatchState, SeatId, SpeechClip, Stats } from '../types'
import { COUNTERS, FACTS, MAX_COUNTERS, MAX_FACTS, MAX_STYLES, STYLES, counterById, factById, styleById } from '../content/cards'
import { FALLACY_TEMPLATES, PREMISE_FRAMES, REBUTTAL_LEADS } from '../content/rhetoric'
import { Rng } from '../rng'
import { clip, composeBuilt, headlineFor, leadBridge, type BuilderSelection } from './compose'
import { detectFallacies } from '../judge/analyze'
import { type Persona } from '../content/personas'
import { defaultAvatarForTier } from '../content/avatars'
import type { CompetitorSpec } from './state'

/**
 * The seam a networked player will slot into: everything a controller may read is the
 * public match state (never the other side's hidden hand), and everything it may do is
 * return an argument or an interrupt. Swapping AIDebater for a remote transport should not
 * touch the reducer.
 */
export interface OpponentView {
  state: MatchState
  /** The seat this controller speaks for. */
  seat: SeatId
}

export interface InterruptCall {
  fallacy: FallacyType
  counterId: string
}

export interface OpponentController {
  readonly kind: 'ai' | 'remote'
  takeTurn(view: OpponentView): Promise<BuiltArgument>
  /** Return null to stay on their feet and let the speech finish. */
  considerInterrupt(view: OpponentView, spokenSoFar: string): Promise<InterruptCall | null>
}

interface AiStyle {
  /** Seconds the rival "thinks" before answering, so pacing feels human. */
  thinkMs: number
}

export function createAIDebater(persona: Persona, style: AiStyle = { thinkMs: 900 }): OpponentController {
  return {
    kind: 'ai',
    async takeTurn(view) {
      const argument = planSpeech(persona, view)
      await sleep(viewThink(persona, style.thinkMs, argument))
      return argument
    },
    async considerInterrupt(view, spokenSoFar) {
      return decideInterrupt(persona, view.seat, view.state, spokenSoFar)
    },
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

function viewThink(persona: Persona, base: number, argument: BuiltArgument): number {
  const length = argument.text.length / 320
  // Rigorous rivals take longer: they are choosing, not filling.
  return Math.round(base * (0.7 + persona.rigour * 0.6) * (0.8 + length))
}

/** Fact choice is where difficulty is actually felt: best-fit evidence vs. loudest evidence. */
function chooseFacts(persona: Persona, state: MatchState, seat: SeatId, rng: Rng): string[] {
  const carried = (seat === 'home' ? state.home : state.away).loadout.factIds
  const used = state.usedFacts[seat]
  const terms = state.motion.keyTerms
  const candidates = carried
    .map((id) => factById(id))
    .filter((f): f is NonNullable<typeof f> => !!f && !used.includes(f.id))

  const scored = candidates.map((fact) => {
    const hits = fact.terms.filter((term) => terms.includes(term)).length
    const domainHit = fact.domains.some((d) => state.motion.domains.includes(d)) ? 1.5 : 0
    const fit = hits * 2 + domainHit * 2
    // Rigour pulls toward the genuinely apt fact; low rigour pulls toward the impressive one.
    const weight = persona.rigour * fit + (1 - persona.rigour) * fact.strength * 0.9
    return { id: fact.id, weight: weight + rng.float(0, 1.5) }
  })

  scored.sort((a, b) => b.weight - a.weight)
  const perTurn = state.round === 1 ? 1 : rng.chance(persona.rigour) ? 2 : 1
  return scored.slice(0, Math.min(perTurn, scored.length)).map((s) => s.id)
}

function choosePremise(persona: Persona, mood: string, rng: Rng) {
  const onMood = PREMISE_FRAMES.filter((p) => p.bestTones.includes(mood as never))
  if (onMood.length && rng.chance(persona.adaptivity)) return rng.pick(onMood)
  return rng.pick(PREMISE_FRAMES)
}

function chooseTone(persona: Persona, mood: string, rng: Rng): BuiltArgument['tone'] {
  if (rng.chance(persona.adaptivity)) return mood as BuiltArgument['tone']
  return persona.tone
}

function rebuttalLead(persona: Persona, state: MatchState, seat: SeatId, rng: Rng): { bridge: string; bridgeClips: SpeechClip[] } | null {
  const last = [...state.log].reverse().find((t) => t.argument.seat !== seat)
  if (!last || (state.round === 1 && persona.rigour < 0.4)) return null
  return leadBridge(rng.pick(REBUTTAL_LEADS), last.argument.headline)
}

/**
 * Deliberately commits a fallacy sometimes. Without this the counter-and-bait strategy
 * has no target, and a perfect opponent is not a game, it is a wall.
 */
function injectFallacy(persona: Persona, state: MatchState, seat: SeatId, rng: Rng): string | null {
  const self = seat === 'home' ? state.home : state.away
  // The *speaker's* own composure: a rattled debater reaches for the cheap shot first.
  const pressure = 1 + (100 - self.composure) / 140
  if (!rng.chance(Math.min(0.85, persona.fallacyProne * pressure))) return null
  const type = rng.pick(Object.keys(FALLACY_TEMPLATES) as FallacyType[])
  // Verbatim, because the same sentence has to exist as a rendered clip.
  return rng.pick(FALLACY_TEMPLATES[type])
}

function planSpeech(persona: Persona, view: OpponentView): BuiltArgument {
  const { state, seat } = view
  const rng = new Rng(`${state.motion.seed}:r${state.round}:${seat}:${state.log.length}`)
  const competitor = seat === 'home' ? state.home : state.away
  const factIds = chooseFacts(persona, state, seat, rng)
  const premise = choosePremise(persona, state.mood, rng)
  const tone = chooseTone(persona, state.mood, rng)
  const lead = rebuttalLead(persona, state, seat, rng)
  const fallacy = injectFallacy(persona, state, seat, rng)

  const selection: BuilderSelection = {
    stance: competitor.side,
    premiseId: premise.id,
    factIds,
    tone,
    bridge: lead?.bridge,
    bridgeClips: lead?.bridgeClips,
  }
  const base = composeBuilt(seat, state.round, state.motion, selection, state.round === 1 ? 'open' : 'rebut')
  const quip = persona.flair > 0.7 ? rng.pick(persona.quips) : null
  const text = [base.text, quip, fallacy].filter(Boolean).join(' ')
  const clips = [...base.clips, ...(quip ? [clip(quip)] : []), ...(fallacy ? [clip(fallacy)] : [])]
  return { ...base, text, clips, headline: headlineFor(text), factIds }
}

/**
 * Interruptions are the real-time half of the game. An aggressive rival jumps early and is
 * wrong more often; a rigorous rival waits for a fallacy it can actually name.
 */
function decideInterrupt(persona: Persona, seat: SeatId, state: MatchState, spokenSoFar: string): InterruptCall | null {
  const own = seat === 'home' ? state.home : state.away
  const rng = new Rng(`${state.motion.seed}:i:${state.round}:${spokenSoFar.length}`)
  const hits = detectFallacies(spokenSoFar)
  // Pair the card with the fallacy it actually answers. Naming the first thing the speech
  // tripped would hand the reducer an objection its own counter cannot support, so the
  // rigorous rival would eat the overrule penalty for reading the speech correctly.
  const answer = own.loadout.counterIds
    .map((id) => counterById(id))
    .filter((card): card is NonNullable<typeof card> => !!card)
    .map((card) => ({ card, fallacy: hits.find((hit) => card.counters.includes(hit.type))?.type }))
    .find((entry): entry is { card: NonNullable<ReturnType<typeof counterById>>; fallacy: FallacyType } => !!entry.fallacy)

  if (answer) {
    const timing = persona.aggression * 0.7 + persona.rigour * 0.3
    if (rng.chance(timing)) return { fallacy: answer.fallacy, counterId: answer.card.id }
    return null
  }
  // A speculative blurt: costs the interrupter when the bench disagrees.
  if (persona.aggression > 0.5 && spokenSoFar.length > 90 && rng.chance((persona.aggression - 0.5) * (1.1 - persona.rigour) * 0.22)) {
    const anyCounter = own.loadout.counterIds.map((id) => counterById(id)).find(Boolean)
    if (anyCounter) return { fallacy: hits[0]?.type ?? 'strawman', counterId: anyCounter.id }
  }
  return null
}

/** Builds the away seat: same card pool, same rules, budgeted by tier. */
export function createRivalSpec(persona: Persona, tier: number, seed: string): CompetitorSpec {
  const rng = new Rng(`${seed}:${persona.id}:loadout`)
  // Never above the player's own shelf: a rival should be beaten with cards you can own.
  const factPool = FACTS.filter((f) => f.tier <= tier)
  const ranked = [...factPool].sort((a, b) => b.strength - a.strength)
  const strong = ranked.slice(0, Math.max(6, ranked.length / 2))
  const picked = rng.sample(strong, Math.min(MAX_FACTS, Math.max(minFactsFor(persona), persona.budget.facts)))
  const ids = dedupeConflicts(picked.map((f) => f.id))

  const counterPool = COUNTERS.filter((c) => c.tier <= tier)
  const counterIds = rng.sample(counterPool, Math.min(MAX_COUNTERS, persona.budget.counters)).map((c) => c.id)
  const stylePool = STYLES.filter((s) => s.tier <= tier)
  const preferred = stylePool.filter((s) => s.tone === persona.tone)
  const style = preferred.length ? preferred : stylePool
  const styleIds = style.length ? [rng.pick(style).id] : []

  const stats: Stats = { ...persona.stats }
  return {
    seat: 'away',
    name: persona.name,
    stats,
    loadout: { factIds: ids, counterIds, styleIds: styleIds.slice(0, MAX_STYLES) },
    avatar: defaultAvatarForTier(tier) as AvatarConfig,
    personaId: persona.id,
  }
}

function minFactsFor(persona: Persona): number {
  return persona.rigour > 0.6 ? 5 : 4
}

/** Contradictory pairs would trip the judge's self-contradiction flag every single turn. */
function dedupeConflicts(ids: string[]): string[] {
  const out: string[] = []
  for (const id of ids) {
    const fact = factById(id)
    if (fact?.contradicts?.some((conflict) => out.includes(conflict))) continue
    out.push(id)
  }
  return out
}

/** Player-side loadout legality, shared by the briefcase screen and the match start. */
export function validateLoadout(loadout: Loadout): { ok: boolean; problems: string[] } {
  const problems: string[] = []
  if (loadout.factIds.length < 2) problems.push('A briefcase needs at least two facts.')
  if (loadout.factIds.length > MAX_FACTS) problems.push(`Facts cap at ${MAX_FACTS}.`)
  if (loadout.counterIds.length > MAX_COUNTERS) problems.push(`Counters cap at ${MAX_COUNTERS}.`)
  if (loadout.styleIds.length < 1) problems.push('Pick at least one rhetorical style.')
  if (loadout.styleIds.length > MAX_STYLES) problems.push(`Styles cap at ${MAX_STYLES}.`)
  if (loadout.factIds.length + loadout.counterIds.length + loadout.styleIds.length < 5) {
    problems.push('A legal briefcase carries at least five items in total.')
  }
  for (const id of loadout.factIds) {
    const fact = factById(id)
    const clash = fact?.contradicts?.find((c) => c > id && loadout.factIds.includes(c))
    if (fact && clash) {
      problems.push(`${fact.name} contradicts ${factById(clash)?.name ?? clash} — the bench will notice.`)
    }
  }
  const styleTones = loadout.styleIds.map((id) => styleById(id)?.tone).filter(Boolean)
  if (new Set(styleTones).size !== styleTones.length) problems.push('Two styles with the same tone waste a slot.')
  return { ok: problems.length === 0, problems }
}
