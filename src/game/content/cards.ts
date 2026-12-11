import type { CounterCard, DomainTag, FactCard, StyleCard } from '../types'

/**
 * Domain vocabulary. Alignment scoring reads these, so a fact's reach is a
 * design decision, not an accident of wording.
 */
export const DOMAIN_TERMS: Record<DomainTag, string[]> = {
  economics: ['cost', 'budget', 'wages', 'jobs', 'growth', 'market', 'inflation', 'spending', 'revenue', 'productivity', 'debt', 'household', 'tax'],
  health: ['health', 'patients', 'care', 'hospital', 'treatment', 'disease', 'mortality', 'wellbeing', 'clinic', 'vaccine', 'mental', 'nursing'],
  climate: ['emissions', 'carbon', 'energy', 'warming', 'pollution', 'climate', 'drought', 'fuel', 'renewable', 'wildlife', 'water', 'grid'],
  technology: ['data', 'algorithm', 'platform', 'privacy', 'software', 'automation', 'internet', 'model', 'device', 'screen', 'breach', 'compute'],
  education: ['students', 'school', 'teachers', 'learning', 'classroom', 'curriculum', 'grades', 'literacy', 'training', 'homework', 'university', 'attendance'],
  justice: ['court', 'crime', 'police', 'prison', 'rights', 'law', 'evidence', 'trial', 'policing', 'sentencing', 'justice', 'docket'],
  ethics: ['consent', 'fairness', 'duty', 'autonomy', 'responsibility', 'harm', 'dignity', 'choice', 'bias', 'surveillance'],
  security: ['defence', 'military', 'borders', 'threat', 'intelligence', 'war', 'safety', 'weapons', 'response', 'infrastructure'],
  culture: ['media', 'art', 'sport', 'tradition', 'language', 'heritage', 'audience', 'content', 'brand', 'community', 'public'],
  governance: ['vote', 'parliament', 'policy', 'regulation', 'government', 'accountability', 'state', 'reform', 'consultation', 'mandate', 'public'],
  sport: ['players', 'league', 'fitness', 'match', 'coaching', 'competition', 'injury', 'stadium', 'fans', 'training'],
}

const t = (...domains: DomainTag[]) => domains.flatMap((d) => DOMAIN_TERMS[d])

export const FACTS: FactCard[] = [
  // ---- Tier 1 · cheap, weak, always available. Anecdote-grade. ----
  {
    id: 'f1-hallway', kind: 'fact', name: 'Hallway Consensus', tier: 1, cost: 0, strength: 2, grade: 'anecdote',
    blurb: 'Everyone in the building has one. It proves almost nothing and everyone agrees with it.',
    domains: ['culture', 'education'], terms: t('culture', 'education'),
    claim: 'Ask anyone in the building and they will tell you the same thing: it is not working the way it was sold.',
    source: 'Anecdote, unverified',
  },
  {
    id: 'f1-clubvote', kind: 'fact', name: 'Club Vote', tier: 1, cost: 25, strength: 2, grade: 'survey',
    blurb: 'A show of hands in one room. Real numbers, tiny sample.',
    domains: ['governance', 'culture'], terms: t('governance', 'culture'),
    claim: 'A show of hands in our own club came out at roughly four to one in favour, and nobody in that room has changed their mind since.',
    source: 'Local vote, n=31',
  },
  {
    id: 'f1-ledger', kind: 'fact', name: 'Attendance Ledger', tier: 1, cost: 30, strength: 3, grade: 'survey',
    blurb: 'Boring bookkeeping that is very hard to argue with.',
    domains: ['education', 'sport'], terms: t('education', 'sport'),
    claim: 'The attendance ledger shows the number dropped every single term after the change, and the ledger was kept by people with no stake in the argument.',
    source: 'Records, three terms',
  },
  {
    id: 'f1-receipts', kind: 'fact', name: 'Receipt Stack', tier: 1, cost: 35, strength: 3, grade: 'anecdote',
    blurb: 'The cost of one thing, multiplied by hope.',
    domains: ['economics'], terms: t('economics'),
    claim: 'The receipts are on the table: the same service cost us eleven percent more than it did two years ago for exactly the same work.',
    source: 'Invoices, 24 months',
  },
  {
    id: 'f1-groupchat', kind: 'fact', name: 'Group Chat Testimony', tier: 1, cost: 40, strength: 2, grade: 'anecdote',
    blurb: 'Loud, recent, and completely unrepresentative.',
    domains: ['technology', 'culture'], terms: t('technology', 'culture'),
    claim: 'Read the messages from the last fortnight — the complaints are not subtle and they are not few.',
    source: 'Testimony',
  },
  {
    id: 'f1-noticeboard', kind: 'fact', name: 'Clinic Noticeboard', tier: 1, cost: 45, strength: 3, grade: 'survey',
    blurb: 'Front-line staff keep their own score because nobody else will.',
    domains: ['health', 'economics'], terms: t('health', 'economics'),
    claim: 'The staff keep their own tally at the front desk because no one else counts, and their tally says the waiting time has doubled.',
    source: 'Internal tally',
  },

  // ---- Tier 2 · local data. Survives a bored audience, not a judge. ----
  {
    id: 'f2-ward', kind: 'fact', name: 'Ward Census', tier: 2, cost: 80, strength: 4, grade: 'survey',
    blurb: 'Your street, counted properly.',
    domains: ['governance', 'economics'], terms: t('governance', 'economics'),
    claim: 'The ward census counted 4,200 households, and a third of them report the exact problem being described as an exception.',
    source: 'Municipal census, n=4,200',
  },
  {
    id: 'f2-commute', kind: 'fact', name: 'Commute Log', tier: 2, cost: 95, strength: 4, grade: 'survey',
    blurb: 'Route data people generate without agreeing to it.',
    domains: ['climate', 'economics'], terms: t('climate', 'economics'),
    claim: 'Aggregated commute data shows people already route around the restriction, which means the restriction moves emissions rather than removing them.',
    source: 'Aggregated routing data',
  },
  {
    id: 'f2-union', kind: 'fact', name: 'Union Roll Call', tier: 2, cost: 110, strength: 5, grade: 'survey',
    blurb: 'Organised workers count their own hours.',
    domains: ['economics', 'justice'], terms: t('economics', 'justice'),
    claim: 'Branch roll calls across nine workplaces log unpaid overtime averaging six hours a week, collected by the people who worked it.',
    source: 'Branch records, n=1,180',
  },
  {
    id: 'f2-complaints', kind: 'fact', name: 'Complaints Register', tier: 2, cost: 120, strength: 5, grade: 'survey',
    blurb: 'An administrative by-product that is impossible to dismiss.',
    domains: ['justice', 'governance'], terms: t('justice', 'governance'),
    claim: 'The complaints register is a bureaucratic accident, which is why it is honest: filings rose 62 percent and were never designed to be published.',
    source: 'Public register',
  },
  {
    id: 'f2-claims', kind: 'fact', name: 'Insurance Claims Ledger', tier: 2, cost: 135, strength: 5, grade: 'survey',
    blurb: 'Someone with money on the line already measured this.',
    domains: ['health', 'climate', 'security'], terms: t('health', 'climate', 'security'),
    claim: 'Insurers priced this risk five years ago and repriced it twice since. Nobody adjusts a model that aggressively because a narrative is popular.',
    source: 'Actuarial filings',
  },
  {
    id: 'f2-panel', kind: 'fact', name: 'Standing Panel', tier: 2, cost: 150, strength: 5, grade: 'survey',
    blurb: 'The same 900 people, asked the same question, monthly.',
    domains: ['health', 'technology'], terms: t('health', 'technology'),
    claim: 'The same 900 respondents were asked the same question monthly for two years, so the trend cannot be a bad week or a news cycle.',
    source: 'Longitudinal panel, n=900',
  },

  // ---- Tier 3 · studies. The first grade that survives a courtroom. ----
  {
    id: 'f3-cohort', kind: 'fact', name: 'Longitudinal Cohort', tier: 3, cost: 210, strength: 6, grade: 'study',
    blurb: 'Fifteen years, twelve thousand subjects, and no room for cherry-picking.',
    domains: ['health', 'economics'], terms: t('health', 'economics'),
    claim: 'A fifteen-year cohort of 12,000 subjects shows the effect holding after controlling for income, and effects that survive controls are effects you can legislate on.',
    source: 'Cohort study, 2021',
  },
  {
    id: 'f3-trial', kind: 'fact', name: 'Randomised Trial', tier: 3, cost: 245, strength: 7, grade: 'study',
    blurb: 'The design that exists specifically to kill this argument.',
    domains: ['education', 'health'], terms: t('education', 'health'),
    claim: 'This was randomised precisely to test the intuition being presented, and the intuition lost: the treatment arm gained 0.3 standard deviations against a matched control.',
    source: 'RCT, preregistered',
  },
  {
    id: 'f3-field', kind: 'fact', name: 'Three-Season Field Trial', tier: 3, cost: 230, strength: 6, grade: 'study',
    blurb: 'Repeated in the real world, not the lab.',
    domains: ['climate', 'health'], terms: t('climate', 'health'),
    claim: 'Three field seasons in different weather years produced the same direction of result, which rules out a single good season being mistaken for proof.',
    source: 'Field trial, 2019–2022',
  },
  {
    id: 'f3-audit', kind: 'fact', name: 'Forensic Audit', tier: 3, cost: 260, strength: 7, grade: 'study',
    blurb: 'Third party, adversarial, and signed.',
    domains: ['economics', 'governance'], terms: t('economics', 'governance'),
    claim: 'An auditor hired by the other side of the deal signed off on the same figure, so the number is not a partisan claim — it is a shared liability.',
    source: 'Independent audit',
  },
  {
    id: 'f3-meta', kind: 'fact', name: 'Meta-Analysis', tier: 3, cost: 290, strength: 7, grade: 'study',
    blurb: 'Sixty-one studies, one weighted answer.',
    domains: ['education', 'health'], terms: t('education', 'health'),
    claim: 'Sixty-one studies were pooled and the weighted effect is small but consistent, so both the hype and the denial are outside the interval.',
    source: 'Meta-analysis, k=61',
  },
  {
    id: 'f3-ethno', kind: 'fact', name: 'Ethnographic Study', tier: 3, cost: 200, strength: 5, grade: 'study',
    blurb: 'Explains why the numbers behave badly.',
    domains: ['culture', 'ethics'], terms: t('culture', 'ethics'),
    claim: 'Eighteen months of observation explains the mechanism the statistics only hint at: people comply in public and reverse in private, which is why measured impact decays.',
    source: 'Ethnography, 18 months',
  },
  {
    id: 'f3-benchmark', kind: 'fact', name: 'Platform Benchmark', tier: 3, cost: 255, strength: 6, grade: 'study',
    blurb: 'Reproducible, versioned, and run by rivals.',
    domains: ['technology', 'security'], terms: t('technology', 'security'),
    claim: 'The benchmark suite is public and versioned; four independent teams reproduced the failure on the same commit, so this is not a vendor slide.',
    source: 'Open benchmark',
  },
  {
    id: 'f3-recidivism', kind: 'fact', name: 'Recidivism Follow-Up', tier: 3, cost: 275, strength: 7, grade: 'study',
    blurb: 'Ten years of rearrest data on both approaches.',
    domains: ['justice', 'economics'], terms: t('justice', 'economics'),
    claim: 'Ten-year rearrest tracking on matched cohorts gives the restorative programme a nine-point advantage, and it is cheaper per year of freedom produced.',
    source: 'Follow-up study, n=6,400',
    contradicts: ['f4-deterrence'],
  },

  // ---- Tier 4 · instruments. Law, not opinion. ----
  {
    id: 'f4-clause', kind: 'fact', name: 'Constitutional Clause', tier: 4, cost: 380, strength: 7, grade: 'statute',
    blurb: 'The law as written, not as wished.',
    domains: ['justice', 'governance', 'ethics'], terms: t('justice', 'governance', 'ethics'),
    claim: 'Section 14 does not balance rights against convenience; it binds the state to a test that this policy has never been shown to satisfy.',
    source: 'Constitution, s.14',
  },
  {
    id: 'f4-precedent', kind: 'fact', name: 'Binding Precedent', tier: 4, cost: 400, strength: 8, grade: 'statute',
    blurb: 'Binding on every court below this one.',
    domains: ['justice'], terms: t('justice'),
    claim: 'The appellate ruling is binding on every court below it in this circuit, and it turned on facts materially identical to ours.',
    source: 'Appellate decision',
    contradicts: ['f4-deterrence'],
  },
  {
    id: 'f4-deterrence', kind: 'fact', name: 'Deterrence Statute', tier: 4, cost: 390, strength: 7, grade: 'statute',
    blurb: 'Certainty beats severity, and the legislature said so on the record.',
    domains: ['justice', 'security'], terms: t('justice', 'security'),
    claim: 'The legislature set mandatory terms precisely because it judged that certainty of consequence, not its severity, is what deters — and that judgement is on the record.',
    source: 'Sentencing Act',
    contradicts: ['f3-recidivism'],
  },
  {
    id: 'f4-framework', kind: 'fact', name: 'Framework Statute', tier: 4, cost: 420, strength: 8, grade: 'statute',
    blurb: 'A duty, a deadline, and a named custodian.',
    domains: ['climate', 'governance'], terms: t('climate', 'governance'),
    claim: 'The statute already defines the duty and the deadline. The argument is not whether the target is wise; it is whether anyone is accountable for missing it.',
    source: 'Framework Act, art. 6',
  },
  {
    id: 'f4-protection', kind: 'fact', name: 'Data Protection Statute', tier: 4, cost: 440, strength: 8, grade: 'statute',
    blurb: 'The practice is already regulated; argue the exception.',
    domains: ['technology', 'ethics'], terms: t('technology', 'ethics'),
    claim: 'Consent recorded inside the product cannot be consent under the statute, because the statute requires a genuine alternative and this one offers none.',
    source: 'Protection Regulation, art. 7',
  },
  {
    id: 'f4-labour', kind: 'fact', name: 'Labour Code Provision', tier: 4, cost: 415, strength: 7, grade: 'statute',
    blurb: 'A classification that survives whatever the contract calls it.',
    domains: ['economics', 'justice'], terms: t('economics', 'justice'),
    claim: 'The code classifies these workers as employees regardless of the label in the contract, and the classification carries the cost whether it is acknowledged or not.',
    source: 'Labour Code, s.2',
  },
  {
    id: 'f4-foi', kind: 'fact', name: 'Disclosure Release', tier: 4, cost: 430, strength: 7, grade: 'statute',
    blurb: 'Signed, dated, and now officially acknowledged.',
    domains: ['governance', 'security'], terms: t('governance', 'security'),
    claim: 'This is not a leak and not a rumour. It is a disclosure release, signed and dated, describing modelling the public was told had not been done.',
    source: 'Disclosure log',
  },
  {
    id: 'f4-dossier', kind: 'fact', name: 'Regulator Dossier', tier: 4, cost: 460, strength: 8, grade: 'statute',
    blurb: 'Someone with the power to refuse already read it.',
    domains: ['health', 'governance'], terms: t('health', 'governance'),
    claim: 'The regulator assembled a 300-page dossier before authorising, which means the safety question was answered by someone with the power to say no.',
    source: 'Regulator dossier',
  },

  // ---- Tier 5 · national scale. ----
  {
    id: 'f5-nationalpanel', kind: 'fact', name: 'National Representative Panel', tier: 5, cost: 640, strength: 8, grade: 'study',
    blurb: 'Drawn from the population, not from the volunteers.',
    domains: ['governance', 'economics'], terms: t('governance', 'economics'),
    claim: 'This is a nationally representative sample, not a volunteer panel, so the result cannot be explained by who felt strongly enough to click.',
    source: 'National panel, n=31,000',
  },
  {
    id: 'f5-supreme', kind: 'fact', name: 'Highest Court Ruling', tier: 5, cost: 720, strength: 9, grade: 'statute',
    blurb: 'Settled at the top of this jurisdiction.',
    domains: ['justice', 'governance'], terms: t('justice', 'governance'),
    claim: 'The highest court in this jurisdiction has already settled the principle, and it settled it against the position being defended.',
    source: 'Supreme Court judgment',
  },
  {
    id: 'f5-growth', kind: 'fact', name: 'Expansion Lifts the Floor', tier: 5, cost: 680, strength: 8, grade: 'study',
    blurb: 'Twenty years of accounts where the floor rose with the ceiling.',
    domains: ['economics'], terms: t('economics'),
    claim: 'Two decades of national accounts show the fastest real wage growth for the bottom quintile occurred during the expansion years — the floor rose with the ceiling.',
    source: 'National accounts, 2004–2024',
    contradicts: ['f5-drag'],
  },
  {
    id: 'f5-drag', kind: 'fact', name: 'Concentration Throttles Growth', tier: 5, cost: 680, strength: 8, grade: 'study',
    blurb: 'The measured cost of the entries that never happened.',
    domains: ['economics', 'governance'], terms: t('economics', 'governance'),
    claim: 'Once four firms hold the margin, price stops tracking cost. The measured drag on aggregate growth is the entry rate that never happened.',
    source: 'Competition authority research',
    contradicts: ['f5-growth'],
  },
  {
    id: 'f5-sovereign', kind: 'fact', name: 'Sovereign Prerogative', tier: 5, cost: 700, strength: 8, grade: 'statute',
    blurb: 'Made by executives, paid for by legislatures.',
    domains: ['governance', 'security'], terms: t('governance', 'security'),
    claim: 'Treaties are made by executives, but they are paid for by legislatures. An obligation no parliament will fund is not a commitment, it is a signature.',
    source: 'Constitutional convention',
    contradicts: ['f5-treaty-binding'],
  },
  {
    id: 'f5-treaty-binding', kind: 'fact', name: 'Ratified Treaty Article', tier: 5, cost: 710, strength: 9, grade: 'statute',
    blurb: 'Ratified without reservation, so the domestic exception was already argued and rejected.',
    domains: ['governance', 'climate'], terms: t('governance', 'climate'),
    claim: 'Article 9 was ratified without reservation, and ratification without reservation means the domestic exception has already been argued and rejected.',
    source: 'Treaty instrument, art. 9',
    contradicts: ['f5-sovereign'],
  },
  {
    id: 'f5-consortium', kind: 'fact', name: 'Multi-Country Trial Consortium', tier: 5, cost: 750, strength: 9, grade: 'study',
    blurb: 'The same result on eleven different health systems.',
    domains: ['health'], terms: t('health'),
    claim: 'Eleven countries ran the protocol on different health systems and different populations. The effect did not depend on any of them.',
    source: 'Consortium trial, 14 sites',
  },
  {
    id: 'f5-modelling', kind: 'fact', name: 'Infrastructure Impact Modelling', tier: 5, cost: 730, strength: 8, grade: 'study',
    blurb: 'Four scenarios, and only one avoids paying for it twice.',
    domains: ['climate', 'economics'], terms: t('climate', 'economics'),
    claim: 'The grid model was run against four demand scenarios, and the deferral case is the only one that does not end in a build-out paid for twice.',
    source: 'Grid modelling report',
  },

  // ---- Tier 6 · global instruments and consensus. ----
  {
    id: 'f6-consensus', kind: 'fact', name: 'Consensus Statement', tier: 6, cost: 1050, strength: 9, grade: 'consensus',
    blurb: 'Six academies and no dissenting submission.',
    domains: ['climate', 'health'], terms: t('climate', 'health'),
    claim: 'Four thousand independent researchers, six academies, and no dissenting submission on the central finding. Disagreement here is not a scientific position, it is a preference.',
    source: 'Joint academies statement',
  },
  {
    id: 'f6-assembly', kind: 'fact', name: 'Assembly Resolution', tier: 6, cost: 1100, strength: 9, grade: 'consensus',
    blurb: 'A vote count standing in for a moral fact.',
    domains: ['governance', 'ethics', 'security'], terms: t('governance', 'ethics', 'security'),
    claim: 'The resolution carried 142 to 7. That margin is not moral authority, but it is the closest thing to a global fact we have.',
    source: 'General Assembly record',
  },
  {
    id: 'f6-advisory', kind: 'fact', name: 'International Advisory Opinion', tier: 6, cost: 1250, strength: 10, grade: 'statute',
    blurb: 'Inaction reclassified as harm delivered.',
    domains: ['justice', 'climate'], terms: t('justice', 'climate'),
    claim: 'The advisory opinion states plainly that inaction by one state is a harm delivered to another. That reframes this from economics to obligation.',
    source: 'International court, advisory opinion',
  },
  {
    id: 'f6-market', kind: 'fact', name: 'Global Market Reaction', tier: 6, cost: 980, strength: 8, grade: 'survey',
    blurb: 'Capital moved before anyone published.',
    domains: ['economics', 'technology'], terms: t('economics', 'technology'),
    claim: 'The repricing happened in ninety minutes across three continents, by people risking capital rather than reputation. That is a measurement, not an opinion.',
    source: 'Market data, event window',
  },
  {
    id: 'f6-groundtruth', kind: 'fact', name: 'Satellite Ground Truth', tier: 6, cost: 1150, strength: 10, grade: 'consensus',
    blurb: 'Two independent instrument networks agreeing.',
    domains: ['climate', 'security'], terms: t('climate', 'security'),
    claim: 'Orbital instruments and ground stations agree independently, and neither was built by anyone with a position in this argument.',
    source: 'Observation network',
  },
  {
    id: 'f6-archive', kind: 'fact', name: 'Declassified Archive', tier: 6, cost: 1200, strength: 9, grade: 'statute',
    blurb: 'The official record admitting what it was built to hide.',
    domains: ['security', 'governance', 'ethics'], terms: t('security', 'governance', 'ethics'),
    claim: 'The documents were classified, then declassified, then indexed. The official record now contains the answer the official record was built to avoid.',
    source: 'Declassified series',
  },
]

export const COUNTERS: CounterCard[] = [
  {
    id: 'c-hominem', kind: 'counter', name: 'Ad Hominem Refusal', tier: 1, cost: 60, power: 14,
    blurb: 'Decline the insult, keep the floor.', counters: ['ad-hominem'],
    domains: ['culture'],
    riposte: 'My character is not evidence. Since we are short on evidence, let me offer some.',
  },
  {
    id: 'c-strawman', kind: 'counter', name: 'Verbatim Correction', tier: 2, cost: 95, power: 16,
    blurb: 'Read your own words back to the room.', counters: ['strawman'],
    domains: ['governance'],
    riposte: 'That is a better argument than mine and it is not the one I made. Mine was narrower and harder.',
  },
  {
    id: 'c-slope', kind: 'counter', name: 'Mechanism Demand', tier: 2, cost: 120, power: 15,
    blurb: 'Force each step of the cascade to be paid for.', counters: ['slippery-slope'],
    domains: ['justice', 'governance'],
    riposte: 'Name the mechanism between step one and step ten. Every link is a decision someone has to make out loud.',
  },
  {
    id: 'c-dilemma', kind: 'counter', name: 'Third Option', tier: 3, cost: 150, power: 17,
    blurb: 'Refuse the binary.', counters: ['false-dilemma'],
    domains: ['economics', 'governance'],
    riposte: 'Those are not the only two doors. Here is the third, and it is the one already being funded.',
  },
  {
    id: 'c-authority', kind: 'counter', name: 'Source Cross-Check', tier: 3, cost: 165, power: 16,
    blurb: 'Ask who paid the expert.', counters: ['appeal-to-authority'],
    domains: ['health', 'technology'],
    riposte: 'Who is the authority, who funds them, and what would change their mind? If nothing, they are not evidence.',
  },
  {
    id: 'c-generalise', kind: 'counter', name: 'Base Rate Reminder', tier: 3, cost: 180, power: 18,
    blurb: 'A vivid case is not a rate.', counters: ['hasty-generalisation'],
    domains: ['education', 'health'],
    riposte: 'One story is a story. The base rate for this outcome is under two percent, and the story is why we notice it.',
  },
  {
    id: 'c-circular', kind: 'counter', name: 'Assumption Exposure', tier: 4, cost: 240, power: 19,
    blurb: 'Show the conclusion hiding in the premise.', counters: ['circular'],
    domains: ['justice', 'ethics'],
    riposte: 'The conclusion is doing the work in the premise. Move it out and there is nothing left to stand on.',
  },
  {
    id: 'c-herring', kind: 'counter', name: 'Return to Motion', tier: 1, cost: 55, power: 12,
    blurb: 'The cheapest counter in the game, and slept on.', counters: ['red-herring'],
    domains: ['governance'],
    riposte: 'That is interesting and it is not the motion. The motion is still in front of us.',
  },
  {
    id: 'c-whataboutism', kind: 'counter', name: 'Parallel Accountability', tier: 2, cost: 140, power: 17,
    blurb: 'Answer both questions at once.', counters: ['whataboutism'],
    domains: ['governance', 'justice', 'ethics'],
    riposte: 'Yes — and that one needs an answer too. Defending it does not answer this, so take both.',
  },
  {
    id: 'c-bandwagon', kind: 'counter', name: 'Popularity Discount', tier: 4, cost: 260, power: 20,
    blurb: 'Consent is not proof.', counters: ['bandwagon'],
    domains: ['culture', 'governance'],
    riposte: 'Most people believed it before they could check. Popularity tells us about marketing, not about the claim.',
  },
]

export const STYLES: StyleCard[] = [
  {
    id: 's-measured', kind: 'style', name: 'Measured Cadence', tier: 1, cost: 0, tone: 'measured',
    blurb: 'Slow, even, impossible to heckle.', domains: ['governance'],
    modifiers: { composure: 1.18, charisma: 0.96 }, signature: 'Let the silence do the work.',
  },
  {
    id: 's-appeal', kind: 'style', name: 'Emotional Appeal', tier: 1, cost: 70, tone: 'emotional',
    blurb: 'One name, one face, one room at a time.', domains: ['health', 'ethics', 'culture'],
    modifiers: { charisma: 1.35, logic: 0.88, crowd: 1.3 }, signature: 'Voice breaks on purpose.',
  },
  {
    id: 's-harddata', kind: 'style', name: 'Hard Data', tier: 2, cost: 190, tone: 'empirical',
    blurb: 'Numbers, spaced so they land.', domains: ['economics', 'technology'],
    modifiers: { logic: 1.32, charisma: 0.9 }, signature: 'Reads the decimal place out loud.',
  },
  {
    id: 's-aggressive', kind: 'style', name: 'Cross-Examination', tier: 2, cost: 175, tone: 'aggressive',
    blurb: 'High pressure, high risk of overreach.', domains: ['justice'],
    modifiers: { logic: 1.1, crowd: 1.12, composure: 0.85 }, signature: 'Points without asking permission.',
  },
  {
    id: 's-witty', kind: 'style', name: 'Disarming Wit', tier: 3, cost: 240, tone: 'witty',
    blurb: 'A laugh is a door you can walk a point through.', domains: ['culture'],
    modifiers: { charisma: 1.28, crowd: 1.22, logic: 0.94 }, signature: 'Delivers the killer line like an aside.',
  },
  {
    id: 's-academic', kind: 'style', name: 'Academic Precision', tier: 3, cost: 265, tone: 'academic',
    blurb: 'Define the terms, win the frame.', domains: ['education', 'health'],
    modifiers: { logic: 1.24, charisma: 0.86, crowd: 0.9 }, signature: 'Cites the page number.',
  },
  {
    id: 's-populist', kind: 'style', name: 'Floor of the Room', tier: 4, cost: 380, tone: 'emotional',
    blurb: 'Turn the audience into a co-author.', domains: ['governance', 'culture'],
    modifiers: { charisma: 1.42, crowd: 1.5, logic: 0.82 }, signature: 'Asks the room a question it answers itself.',
  },
  {
    id: 's-procedural', kind: 'style', name: 'Procedural Blade', tier: 4, cost: 420, tone: 'academic',
    blurb: 'The rules are the argument.', domains: ['justice', 'governance'],
    modifiers: { logic: 1.3, composure: 1.25, crowd: 0.82 }, signature: 'Objects before the sentence finishes.',
  },
]

export const ALL_CARDS = [...FACTS, ...COUNTERS, ...STYLES]

export const CARD_BY_ID: Record<string, (typeof ALL_CARDS)[number]> = Object.fromEntries(
  ALL_CARDS.map((c) => [c.id, c]),
)

export const factById = (id: string): FactCard | undefined => FACTS.find((f) => f.id === id)
export const counterById = (id: string): CounterCard | undefined => COUNTERS.find((c) => c.id === id)
export const styleById = (id: string): StyleCard | undefined => STYLES.find((s) => s.id === id)

/** What a fresh account can put in the briefcase before earning anything. */
export const STARTER_FACTS = ['f1-hallway', 'f1-clubvote', 'f1-receipts']
export const STARTER_COUNTERS = ['c-herring']
export const STARTER_STYLES = ['s-measured']

export const MAX_FACTS = 8
export const MAX_COUNTERS = 4
export const MAX_STYLES = 2
/** A briefcase needs at least this many slots filled to be legal. */
export const MIN_BRIEFCASE = 5
