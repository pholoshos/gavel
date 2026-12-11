/**
 * Core vocabulary for the whole game. Pure data — no React, no three, no I/O.
 * Anything that touches the DOM or a socket lives elsewhere.
 */

export type SeatId = 'home' | 'away'

export type CardKind = 'fact' | 'counter' | 'style'

/** Delivery registers. The crowd mood rotates each round and favours one of them. */
export type Tone = 'measured' | 'emotional' | 'empirical' | 'aggressive' | 'witty' | 'academic'

export type FallacyType =
  | 'ad-hominem'
  | 'strawman'
  | 'slippery-slope'
  | 'false-dilemma'
  | 'appeal-to-authority'
  | 'hasty-generalisation'
  | 'circular'
  | 'red-herring'
  | 'whataboutism'
  | 'bandwagon'

export type DomainTag =
  | 'economics'
  | 'health'
  | 'climate'
  | 'technology'
  | 'education'
  | 'justice'
  | 'ethics'
  | 'security'
  | 'culture'
  | 'governance'
  | 'sport'

/** How much a claim is worth when a judge with strict evidence rules is listening. */
export type EvidenceGrade = 'anecdote' | 'survey' | 'study' | 'statute' | 'consensus'

export const EVIDENCE_RANK: Record<EvidenceGrade, number> = {
  anecdote: 0,
  survey: 1,
  study: 2,
  statute: 3,
  consensus: 4,
}

export interface BaseCard {
  id: string
  name: string
  kind: CardKind
  /** Lowest venue tier allowed to buy it. */
  tier: number
  /** Study credits to unlock. */
  cost: number
  blurb: string
  domains: DomainTag[]
}

export interface FactCard extends BaseCard {
  kind: 'fact'
  /** The sentence fragment the briefcase injects into an argument. */
  claim: string
  /** Provenance, printed on the card face. */
  source: string
  /** Base evidentiary weight, 1..10 before Logic scaling. */
  strength: number
  grade: EvidenceGrade
  /** Terms that make this fact read as on-topic. */
  terms: string[]
  /** Fact ids that cannot sit in the same briefcase without a contradiction penalty. */
  contradicts?: string[]
}

export interface CounterCard extends BaseCard {
  kind: 'counter'
  counters: FallacyType[]
  /** The line delivered when the counter lands. */
  riposte: string
  /** Composure damage inflicted on the opponent. */
  power: number
}

export interface StyleCard extends BaseCard {
  kind: 'style'
  tone: Tone
  /** Multipliers applied to the scorecard axes while this style is equipped. */
  modifiers: Partial<Record<'logic' | 'charisma' | 'composure' | 'crowd', number>>
  signature: string
}

export type AnyCard = FactCard | CounterCard | StyleCard

export interface AvatarConfig {
  /** Rigged body model id from the asset manifest; falls back to a block figure if absent. */
  bodyId: string
  suitId: string
  accentId: string
  glassesId: string
  briefcaseId: string
}

/** Upgradeable character stats, 1..12 after spending earned points. */
export interface Stats {
  logic: number
  charisma: number
  composure: number
  research: number
}

export interface Loadout {
  factIds: string[]
  counterIds: string[]
  styleIds: string[]
}

export type ArgumentIntent = 'open' | 'rebut' | 'counter' | 'objection' | 'closing'

export interface ArgumentTemplate {
  stance: string
  premise: string
  factIds: string[]
  tone: Tone
}

/**
 * One spoken unit inside a speech. `key` addresses a line in the authored script, which means an
 * MP3 may already exist for it; a clip with no key is something nobody could have written in
 * advance — typed free text — and gets synthesised at runtime instead.
 *
 * `voice` exists because a rebuttal quotes the other side: the quoted span plays back in the voice
 * of whoever originally said it, which is the same rendered clip they used, not an impression.
 */
export interface SpeechClip {
  text: string
  key: string | null
  voice?: 'self' | 'rival'
}

export interface BuiltArgument {
  id: string
  seat: SeatId
  intent: ArgumentIntent
  /** Prose the judge actually reads, whether typed or assembled. */
  text: string
  /** The speakable parts, in order. Connective prose lives in `text`; clips are the authored units. */
  clips: SpeechClip[]
  /** Short label the crowd reacts to. */
  headline: string
  template: ArgumentTemplate | null
  factIds: string[]
  tone: Tone
  round: number
}

export interface ScoreCard {
  alignment: number
  validity: number
  rebuttal: number
  delivery: number
}

export type JudgeFlag =
  | 'off-topic'
  | 'unequipped-fact'
  | 'inadmissible'
  | 'reused-fact'
  | 'self-contradiction'
  | 'fallacy'
  | 'countered'
  | 'interrupted'
  | 'stalling'
  | 'strong-rebuttal'
  | 'crowd-pleaser'

export interface JudgeVerdict {
  scores: ScoreCard
  /** Points pushed onto the evidence track for the author. */
  evidence: number
  /** Signed crowd movement, positive favours the author. */
  crowdSwing: number
  /** Composure delta for the author (negative when punished). */
  selfComposure: number
  /** Composure damage dealt to the opponent. */
  rivalComposure: number
  fallacies: FallacyType[]
  flags: JudgeFlag[]
  comment: string
  coaching: string
  /** Itemised reasons behind the numbers, so a deduction is never silent. */
  notes?: string[]
}

export interface TurnRecord {
  argument: BuiltArgument
  verdict: JudgeVerdict
  round: number
  /** Seconds the speaker actually used out of the clock. */
  timeUsed: number
}

/** A live interruption during a speech. `valid` is decided by the interrupter's aim,
 *  not by the judge's mercy: an objection with nothing behind it costs the interrupter.
 *  A `chair` cut-off is the venue's own rule, so it never costs either speaker composure. */
export interface InterruptRecord {
  by: SeatId
  against: SeatId
  valid: boolean
  counterId: string | null
  fallacy: FallacyType | null
  label: string
  round: number
  origin: 'objection' | 'chair'
}

export interface Competitor {
  seat: SeatId
  name: string
  /** Which side of the motion this debater is defending. */
  side: 'pro' | 'con'
  avatar: AvatarConfig
  stats: Stats
  loadout: Loadout
  /** 0..100. At zero the debater loses their nerve and forfeits the floor. */
  composure: number
  evidence: number
  personaId: string | null
}

/**
 * `speech` = composing an argument, `reveal` = the words are being delivered in the room
 * and can be interrupted, `verdict` = the bench has spoken, `interlude` = crowd drift
 * between rounds.
 */
export type MatchPhase = 'briefing' | 'speech' | 'reveal' | 'verdict' | 'interlude' | 'finished'

export type WinPath = 'evidence' | 'composure' | 'crowd' | 'forfeit' | 'decision'

export interface MatchState {
  phase: MatchPhase
  round: number
  maxRounds: number
  active: SeatId
  /** Seconds left on the active speaker's clock. */
  clock: number
  /** Flattened venue rules the reducer needs, so it never has to look anything up. */
  turnSeconds: number
  crowdVolatility: number
  /** Seat that spoke first this round; the other side answers them. */
  roundOpener: SeatId
  /** -100 hard against home .. +100 hard for home. */
  crowd: number
  home: Competitor
  away: Competitor
  log: TurnRecord[]
  usedFacts: Record<SeatId, string[]>
  streak: Record<SeatId, number>
  /** Seat that has earned a cinematic Closing Statement. */
  spotlight: SeatId | null
  /** The motion's own register this round — the room's temperament, not a difficulty dial. */
  mood: Tone
  motion: Motion
  winner: SeatId | null
  winPath: WinPath | null
  notes: string[]
  /** The speech awaiting delivery/score. Null while composing. */
  pending: BuiltArgument | null
  /** How many characters of `pending` have been spoken aloud in the room. */
  revealChars: number
  /** Words per second the room hears; scales with composure and Research Speed. */
  deliveryRate: number
  interrupt: InterruptRecord | null
  /** Last verdict, kept for the banner and the 3D score burst. */
  lastVerdict: JudgeVerdict | null
  /** Increments on every state change so transient 3D effects can react exactly once. */
  revision: number
}

export interface Motion {
  id: string
  seed: string
  tier: number
  title: string
  context: string
  domains: DomainTag[]
  /** Derived from the subject pools; the alignment scorer reads these. */
  keyTerms: string[]
  sides: { pro: string; con: string }
}

export interface MatchResult {
  motionId: string
  won: boolean
  path: WinPath | null
  rounds: number
  reputation: number
  clout: number
  credits: number
  at: string
}
