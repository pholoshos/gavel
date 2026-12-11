import type { DomainTag, Motion } from '../types'
import { Rng, todayKey } from '../rng'

interface MotionSeed {
  id: string
  tiers: number[]
  title: string
  context: string
  domains: DomainTag[]
  keyTerms: string[]
  sides: { pro: string; con: string }
}

/**
 * Authored motions, then remixed procedurally. Pure template generation produces
 * grammatical nonsense ("This house would ban friction"), so the motion itself is
 * hand-written and the procedural layer is scope, constraint and framing — which is
 * where the variety actually comes from anyway.
 */
const SEEDS: MotionSeed[] = [
  // ---- Tier 1 · classroom ----
  { id: 'homework', tiers: [1], title: 'This club should abolish mandatory homework', context: 'Northgate debate season, and the staff room is furious.', domains: ['education', 'ethics'], keyTerms: ['homework', 'students', 'learning', 'teachers', 'grades', 'classroom', 'school'], sides: { pro: 'Abolish', con: 'Keep' } },
  { id: 'phones', tiers: [1], title: 'This school should ban phones from the whole campus, not just lessons', context: 'A teacher lost a phone to a betting group. Nothing has been the same since.', domains: ['education', 'technology'], keyTerms: ['phones', 'students', 'screen', 'school', 'attention', 'learning', 'breach'], sides: { pro: 'Ban', con: 'Permit' } },
  { id: 'prom', tiers: [1], title: 'The prom budget should go to the robotics team instead', context: 'One hall. One trophy. Two hundred students who cannot both be right.', domains: ['education', 'economics', 'culture'], keyTerms: ['budget', 'students', 'cost', 'club', 'spending', 'team'], sides: { pro: 'Robotics', con: 'Prom' } },
  { id: 'sport', tiers: [1], title: 'Attendance at a sport should count towards the grade', context: 'Sixty students, four buses, one very motivated form tutor.', domains: ['education', 'sport'], keyTerms: ['attendance', 'sport', 'students', 'grades', 'fitness', 'training'], sides: { pro: 'Count it', con: 'Leave it out' } },
  { id: 'streaming', tiers: [1, 2], title: 'The best film of the year is the one everyone streamed alone', context: 'Awards season, and the room has already chosen sides.', domains: ['culture'], keyTerms: ['film', 'media', 'audience', 'content', 'art', 'streaming'], sides: { pro: 'Streaming', con: 'Cinema' } },

  // ---- Tier 2 · community hall ----
  { id: 'development', tiers: [2], title: 'This association should back the estate redevelopment as proposed', context: 'Forty flats where the bowling green is, and a vote that decides both.', domains: ['governance', 'economics', 'climate'], keyTerms: ['housing', 'development', 'rates', 'cost', 'community', 'land', 'water'], sides: { pro: 'Back it', con: 'Block it' } },
  { id: 'traffic', tiers: [2], title: 'Through-traffic should be banned from residential streets at all hours', context: 'The school run, the delivery vans, and one councillor with a spreadsheet.', domains: ['climate', 'governance', 'health'], keyTerms: ['traffic', 'emissions', 'street', 'safety', 'pollution', 'water', 'health'], sides: { pro: 'Ban', con: 'Manage' } },
  { id: 'library', tiers: [2], title: 'The library should stay open late even if the pool closes earlier', context: 'One budget line, two constituencies, one exhausted treasurer.', domains: ['economics', 'education', 'culture'], keyTerms: ['library', 'budget', 'public', 'students', 'cost', 'community'], sides: { pro: 'Library', con: 'Pool' } },
  { id: 'streetname', tiers: [2], title: 'This street should be renamed', context: 'A hundred years of postboxes against one biography.', domains: ['culture', 'governance', 'ethics'], keyTerms: ['heritage', 'name', 'community', 'tradition', 'cost', 'public'], sides: { pro: 'Rename', con: 'Retain' } },
  { id: 'chickens', tiers: [2], title: 'Residents should be allowed to keep hens on domestic plots', context: 'Six hens, four complaints, and a bylaw from 1974.', domains: ['governance', 'climate', 'ethics'], keyTerms: ['plot', 'animals', 'bylaw', 'community', 'waste', 'land'], sides: { pro: 'Allow', con: 'Prohibit' } },

  // ---- Tier 3 · boardroom ----
  { id: 'return-office', tiers: [3], title: 'This board should recall every hybrid employee to five days a week', context: 'Property costs are fixed. Output measurements are not.', domains: ['economics', 'technology', 'health'], keyTerms: ['wages', 'productivity', 'cost', 'remote', 'office', 'staff', 'output'], sides: { pro: 'Recall', con: 'Stay hybrid' } },
  { id: 'four-day', tiers: [3, 4], title: 'The four-day week should be adopted without a pay cut', context: 'The pilot ran for eight months and both camps claim the same data.', domains: ['economics', 'health'], keyTerms: ['wages', 'hours', 'productivity', 'growth', 'cost', 'staff', 'revenue'], sides: { pro: 'Adopt', con: 'Reject' } },
  { id: 'buy-vs-build', tiers: [3], title: 'The company should acquire the competitor rather than rebuild the product', context: 'A term sheet on one screen, an engineering roadmap on the other.', domains: ['economics', 'technology'], keyTerms: ['acquisition', 'cost', 'revenue', 'market', 'platform', 'debt', 'growth'], sides: { pro: 'Acquire', con: 'Build' } },
  { id: 'ai-support', tiers: [3, 4], title: 'Customer support headcount should be replaced with an automated model', context: 'Ninety seconds average handling time and a churn number nobody trusts.', domains: ['technology', 'economics'], keyTerms: ['automation', 'model', 'cost', 'staff', 'platform', 'customers', 'algorithm'], sides: { pro: 'Automate', con: 'Keep staff' } },
  { id: 'dividends', tiers: [3], title: 'Retained earnings should fund expansion instead of a special dividend', context: 'Shareholders are in the room. Half of them are also employees.', domains: ['economics'], keyTerms: ['dividend', 'revenue', 'growth', 'investment', 'debt', 'market', 'shareholders'], sides: { pro: 'Expand', con: 'Distribute' } },

  // ---- Tier 4 · district court ----
  { id: 'stop-and-search', tiers: [4], title: 'The search was lawful under the stop-and-search power', context: 'Courtroom 3B, day four, and a tape that cuts out at the wrong second.', domains: ['justice', 'ethics', 'security'], keyTerms: ['search', 'police', 'rights', 'evidence', 'policing', 'court', 'consent'], sides: { pro: 'Lawful', con: 'Unlawful' } },
  { id: 'juveniles', tiers: [4], title: 'The names of juvenile offenders should be publishable for violent crime', context: 'A victim\'s mother in row three and a defence lawyer with a psychology report.', domains: ['justice', 'ethics', 'culture'], keyTerms: ['sentencing', 'youth', 'crime', 'court', 'rights', 'media', 'rehabilitation'], sides: { pro: 'Publish', con: 'Protect' } },
  { id: 'liability', tiers: [4], title: 'The platform is liable for what its recommendation engine promoted', context: 'The clip was uploaded by a user. The distribution was not.', domains: ['technology', 'justice', 'ethics'], keyTerms: ['platform', 'liability', 'algorithm', 'harm', 'court', 'data', 'duty'], sides: { pro: 'Liable', con: 'Not liable' } },
  { id: 'tenants', tiers: [4], title: 'The landlord may end the tenancy for owner occupation', context: 'Sixteen years at the same address, and a clause that was signed without being read.', domains: ['justice', 'economics'], keyTerms: ['tenancy', 'housing', 'rent', 'court', 'contract', 'rights', 'landlord'], sides: { pro: 'Possession', con: 'Remain' } },
  { id: 'whistleblower', tiers: [4, 5], title: 'The disclosure was protected despite breaching the confidentiality clause', context: 'Two hundred pages, three redactions, one public interest test.', domains: ['justice', 'governance', 'ethics'], keyTerms: ['disclosure', 'whistleblower', 'law', 'evidence', 'public', 'contract', 'harm'], sides: { pro: 'Protected', con: 'Actionable' } },
  { id: 'damages', tiers: [4], title: 'Punitive damages should be available for corporate negligence', context: 'Compensatory figures that everyone agrees are too small to change behaviour.', domains: ['justice', 'economics'], keyTerms: ['damages', 'negligence', 'cost', 'court', 'compensation', 'duty'], sides: { pro: 'Allow', con: 'Refuse' } },

  // ---- Tier 5 · legislature ----
  { id: 'voting-age', tiers: [5], title: 'This legislature would lower the voting age to sixteen', context: 'A coalition depends on three votes and one opinion poll.', domains: ['governance', 'education', 'ethics'], keyTerms: ['vote', 'ballot', 'youth', 'parliament', 'mandate', 'citizen', 'reform'], sides: { pro: 'Government', con: 'Opposition' } },
  { id: 'conscription', tiers: [5], title: 'National service should be reinstated, civilian or military', context: 'An army at half strength and a generation already in debt.', domains: ['security', 'economics', 'ethics'], keyTerms: ['service', 'defence', 'military', 'consent', 'cost', 'training', 'state'], sides: { pro: 'Government', con: 'Opposition' } },
  { id: 'carbon-tax', tiers: [5, 6], title: 'A carbon tax should replace the current subsidy regime', context: 'Two hundred MPs and a fuel lobby that arrived early.', domains: ['climate', 'economics', 'governance'], keyTerms: ['carbon', 'emissions', 'tax', 'subsidy', 'energy', 'cost', 'grid'], sides: { pro: 'Government', con: 'Opposition' } },
  { id: 'bailouts', tiers: [5], title: 'Strategic industries should be nationalised after rescue', context: 'The taxpayer already paid. The question is what they bought.', domains: ['economics', 'governance'], keyTerms: ['nationalise', 'debt', 'budget', 'industry', 'state', 'revenue', 'regulation'], sides: { pro: 'Government', con: 'Opposition' } },
  { id: 'surveillance', tiers: [5, 6], title: 'Facial recognition should be licensed for public transport', context: 'A terrorism trial, a missing persons statistic, and a privacy commissioner who is tired.', domains: ['security', 'technology', 'ethics'], keyTerms: ['surveillance', 'privacy', 'data', 'camera', 'rights', 'threat', 'consent'], sides: { pro: 'Government', con: 'Opposition' } },
  { id: 'senate', tiers: [5], title: 'The upper house should be elected rather than appointed', context: 'Every reform committee for forty years, all reaching the same unpublished conclusion.', domains: ['governance'], keyTerms: ['parliament', 'senate', 'appointment', 'vote', 'reform', 'accountability', 'state'], sides: { pro: 'Elect', con: 'Appoint' } },

  // ---- Tier 6 · assembly ----
  { id: 'corridor', tiers: [6], title: 'The assembly should authorise a humanitarian corridor without host consent', context: 'Three delegations, one resolution draft, and forty minutes.', domains: ['security', 'ethics', 'governance'], keyTerms: ['corridor', 'sovereignty', 'refugees', 'mandate', 'intervention', 'rights', 'state'], sides: { pro: 'Affirmative bloc', con: 'Sovereignty bloc' } },
  { id: 'geoengineering', tiers: [6], title: 'Solar geoengineering should be moratoriumed until governance exists first', context: 'One state has already begun trials. Others are watching.', domains: ['climate', 'governance', 'ethics'], keyTerms: ['geoengineering', 'emissions', 'governance', 'research', 'risk', 'treaty', 'solar'], sides: { pro: 'Moratorium', con: 'Proceed' } },
  { id: 'model-moratorium', tiers: [6], title: 'Frontier model training above a compute threshold requires a licence', context: 'Three governments have drafted the same bill and none agree on the threshold.', domains: ['technology', 'security', 'ethics'], keyTerms: ['compute', 'model', 'licence', 'algorithm', 'risk', 'innovation', 'regulation'], sides: { pro: 'Licence', con: 'No licence' } },
  { id: 'debt', tiers: [6], title: 'Sovereign debt owed to public lenders should be written off after a climate disaster', context: 'The reconstruction bill arrives before the condolence book closes.', domains: ['economics', 'climate', 'governance'], keyTerms: ['debt', 'sovereign', 'reconstruction', 'climate', 'lender', 'interest', 'aid'], sides: { pro: 'Write off', con: 'Restructure' } },
  { id: 'veto', tiers: [6], title: 'Permanent Security Council veto should be abolished', context: 'Seventy-eight years of precedent against one drafting committee.', domains: ['governance', 'security'], keyTerms: ['veto', 'council', 'reform', 'mandate', 'state', 'resolution', 'accountability'], sides: { pro: 'Abolish', con: 'Retain' } },
  { id: 'patent', tiers: [6], title: 'Pandemic medical patent rights should be automatically suspended in a declared emergency', context: 'The doses exist on paper. They do not exist in the cold chain.', domains: ['health', 'economics', 'ethics'], keyTerms: ['patent', 'vaccine', 'licence', 'pharmaceutical', 'access', 'innovation', 'trial'], sides: { pro: 'Suspend', con: 'Protect' } },
]

interface Constraint {
  id: string
  clause: string
  terms: string[]
  tiers: number[]
}

/** Scope riders that reframe a motion without breaking it. */
const CONSTRAINTS: Constraint[] = [
  { id: 'cost', tiers: [2, 3, 5, 6], clause: 'provided the cost is fully met within one budget cycle', terms: ['cost', 'budget', 'revenue', 'debt'] },
  { id: 'pilot', tiers: [1, 2, 3], clause: 'as a three-year pilot with an independent evaluation', terms: ['trial', 'evidence', 'evaluation', 'pilot'] },
  { id: 'reverse', tiers: [2, 4, 5], clause: 'with a sunset clause and a route to reverse it', terms: ['reform', 'review', 'law', 'mandate'] },
  { id: 'affected', tiers: [1, 2, 4, 5, 6], clause: 'where those most affected hold a deciding vote', terms: ['consent', 'public', 'community', 'rights', 'vote'] },
  { id: 'no-harm', tiers: [3, 4, 5, 6], clause: 'only where no measurable harm falls on the lowest income group', terms: ['fairness', 'harm', 'wages', 'household'] },
  { id: 'data', tiers: [3, 5, 6], clause: 'conditional on open publication of the underlying data', terms: ['data', 'evidence', 'transparency', 'accountability'] },
  { id: 'border', tiers: [5, 6], clause: 'applying only to jurisdictions already at the agreed threshold', terms: ['state', 'treaty', 'regulation', 'borders'] },
]

const SEED_BY_TIER: Record<number, MotionSeed[]> = {}
for (const s of SEEDS) {
  for (const tier of s.tiers) (SEED_BY_TIER[tier] ??= []).push(s)
}

/**
 * Build a motion. Pass an explicit seed to replay a match; omit it and the seed
 * becomes today's date, so every player on earth argues the same motion per day.
 */
export function generateMotion(tier: number, seed?: string): Motion {
  const resolvedSeed = seed ?? `${todayKey()}:tier${tier}`
  const rng = new Rng(resolvedSeed)
  const pool = SEED_BY_TIER[tier] ?? SEED_BY_TIER[1]
  const base = rng.pick(pool)
  const applicable = CONSTRAINTS.filter((c) => c.tiers.includes(tier))
  const withConstraint = applicable.length > 0 && rng.chance(tier >= 3 ? 0.6 : 0.42)
  const constraint = withConstraint ? rng.pick(applicable) : null

  const title = constraint ? `${base.title}, ${constraint.clause}` : base.title
  const keyTerms = [...new Set([...base.keyTerms, ...(constraint ? constraint.terms : [])])]

  return {
    id: `${base.id}${constraint ? `-${constraint.id}` : ''}`,
    seed: resolvedSeed,
    tier,
    title: title.charAt(0).toUpperCase() + title.slice(1),
    context: base.context,
    domains: base.domains,
    keyTerms,
    sides: base.sides,
  }
}

export const ALL_MOTION_IDS = SEEDS.map((s) => s.id)

/** Distinct motions reachable for a tier — used by the studies screen. */
export function motionCountForTier(tier: number): number {
  const bases = (SEED_BY_TIER[tier] ?? []).length
  const constraints = CONSTRAINTS.filter((c) => c.tiers.includes(tier)).length
  return bases * (constraints + 1)
}

export function constraintsForTier(tier: number): Constraint[] {
  return CONSTRAINTS.filter((c) => c.tiers.includes(tier))
}
