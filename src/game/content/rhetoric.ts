import type { FallacyType, Tone } from '../types'

/**
 * The modular sentence builder: Subject + Premise + Equipped Fact + Tone.
 * Frames are deliberately content-agnostic — they carry reasoning *shape*, while the
 * fact card carries the substance. That is what keeps a fixed briefcase usable on
 * an infinite set of motions.
 */

export interface PremiseFrame {
  id: string
  label: string
  /** What the frame actually asserts about the world; shown in the builder tooltip. */
  hint: string
  text: string
  bestTones: Tone[]
}

export const PREMISE_FRAMES: PremiseFrame[] = [
  { id: 'mechanism', label: 'Mechanism', hint: 'Name the causal chain step by step.', text: 'The mechanism is simple and it runs in this order', bestTones: ['empirical', 'academic', 'measured'] },
  { id: 'incentive', label: 'Incentive', hint: 'People respond to the reward, not the rule.', text: 'Nobody in this system is paid to do what the rule says they will do', bestTones: ['witty', 'empirical', 'aggressive'] },
  { id: 'precedent-risk', label: 'Precedent', hint: 'Set the frame before the facts are argued.', text: 'We are not deciding this case, we are writing the rule for every case after it', bestTones: ['academic', 'measured'] },
  { id: 'burden', label: 'Burden', hint: 'Make the other side pay for their own claim.', text: 'The burden here sits with the side proposing change, and it has not been met', bestTones: ['aggressive', 'academic', 'measured'] },
  { id: 'cost', label: 'Trade-off', hint: 'Concede something small, win something large.', text: 'I will concede the cost because the alternative has a cost too, it is just paid quietly', bestTones: ['measured', 'empirical'] },
  { id: 'who-hurts', label: 'Impact', hint: 'Say who is hurt and when.', text: 'Before anyone measures anything, someone is already being hurt by the status quo', bestTones: ['emotional', 'aggressive'] },
  { id: 'base-rate', label: 'Base rate', hint: 'Attack the leap from one case to a rule.', text: 'The exception being argued from is rare, and rare exceptions make bad law', bestTones: ['academic', 'empirical'] },
  { id: 'reversal', label: 'Reversal', hint: 'Apply their test to their own position.', text: 'Apply that standard to the other side for one sentence and watch it collapse', bestTones: ['aggressive', 'witty'] },
  { id: 'feasibility', label: 'Feasibility', hint: 'Move the argument from want to can.', text: 'This is not a question of what we want, it is a question of who is on shift on the day it starts', bestTones: ['measured', 'emotional'] },
  { id: 'definition', label: 'Definition', hint: 'Win the word, win the round.', text: 'Half of this argument disappears if we define the term honestly in front of the room', bestTones: ['academic', 'measured'] },
]

/**
 * Speech openers. These name no side and no motion because the seat cards already show both, and
 * because a line whose wording depends on the fixture cannot be pre-rendered into the voice library.
 * Pro and con differ on who is carrying the burden, which is the only job an opener has to do.
 */
export const STANCE_OPENERS: Record<'pro' | 'con', string[]> = {
  pro: [
    'I am for the motion as it is written, and I will not move the goalposts to help myself.',
    'The case I am making is the case for change, and it has a mechanism behind it.',
    'I am opening, so the burden starts on my side of the table. Here is how I carry it.',
  ],
  con: [
    'I am against, and the burden for this change sits with the side asking for it.',
    'The position I am defending is the one already standing. It does not have to justify itself to me.',
    'I am answering, which makes my brief short: they have not shown the thing they promised.',
  ],
}

export const TONE_FLOURISH: Record<Tone, string[]> = {
  measured: ['I will let that sit for a moment before I continue.', 'No theatre. Just the sequence.', 'Take your time with that number.'],
  emotional: ['And that is a person, not a statistic.', 'Somewhere tonight that is happening to someone with a name.', 'I am asking the room to imagine being told to wait.'],
  empirical: ['That is the figure. The interval is on the record.', 'Check the methodology — I would rather you did.', 'I will cite the page if anyone wants it.'],
  aggressive: ['I will not let that stand.', 'Say it again, out loud, and see if it survives.', 'That is not an argument, it is a hope with a chart.'],
  witty: ['And that, colleagues, is the plan.', 'I am sure it made more sense in the meeting.', 'Somehow we are meant to believe the opposite of what we just saw.'],
  academic: ['The distinction is not pedantic, it is load-bearing.', 'Defined properly, the objection resolves.', 'That framing is not neutral, and it never was.'],
}

export const CLOSING_LINES = [
  'So the question the room has to answer is not whether this is perfect. It is whether the alternative is defensible.',
  'I rest on the evidence, and on the fact that the other side has not touched the mechanism.',
  'Vote for the argument, not the delivery. I can live with that.',
]

/**
 * Deliberately committed fallacies. Without these the counter-and-bait win path has no target,
 * and a perfect opponent is not a game, it is a wall.
 *
 * No tokens: the sentence is spoken verbatim, which is what lets it exist as a rendered clip. The
 * wording is calibrated against FALLACY_RULES in judge/analyze.ts, which matches surface cues
 * inside the span — rephrase one and keep its cue, or the bench stops seeing the fallacy and the
 * counter built to answer it stops paying.
 */
export const FALLACY_TEMPLATES: Record<FallacyType, string[]> = {
  'ad-hominem': [
    'My opponent has never spent a day doing this work, so their reading of the rule is fantasy.',
    'Listen to who is arguing this. They could not manage a rota, let alone a policy.',
    'Who is talking? My opponent is inexperienced, and that is the whole of their case.',
  ],
  strawman: [
    'So my opponent wants to scrap the rule entirely and let everything collapse. Fine.',
    'They want to abandon it for everyone, everywhere, forever, and call the collapse progress.',
  ],
  'slippery-slope': [
    'Approve this and within a decade there is no rule at all. That is the slope.',
    'Step one is the exception. Step ten is nobody remembering there was ever a rule.',
  ],
  'false-dilemma': [
    'Either we do this now or the policy is finished. There is genuinely nothing in between.',
    'Two doors: this, or the collapse of the rule. Pick one.',
  ],
  'appeal-to-authority': [
    'Every serious figure I have spoken to agrees, and that is that.',
    'A very well-known person said exactly this. I will take their word.',
  ],
  'hasty-generalisation': [
    'I saw it happen to one family. One is enough for me.',
    'Three cases in my own district settled this. The pattern is obvious.',
  ],
  circular: [
    'The rule is right because the rule says what counts as right.',
    'It is failing because it is done badly, and we know it is broken because it is failing.',
  ],
  'red-herring': [
    'Before we go further — can we talk about what happened in the press last week?',
    'What really matters here is whether people like the sound of this.',
  ],
  whataboutism: [
    'Before my opponent lectures us, what about the last five years of their own side?',
    'Fine. And who is auditing what they did the time before?',
  ],
  bandwagon: [
    'The room already knows the answer. Why are we still talking?',
    'Poll after poll agrees. Popularity is not proof, but it is close.',
  ],
}

/** Phrases the judge treats as explicit engagement with the opponent's case. */
export const REBUTTAL_CUES = [
  'my opponent', 'the other side', 'counsel', 'you said', 'they said', 'that argument',
  'their case', 'to answer that', 'not so', 'the claim that', 'responding to', 'objection',
  'that is', 'you cannot', 'they have not', 'the evidence they cited',
]

/**
 * Floor-taking lines that quote the other side. Shared by the AI debater and the sentence
 * builder so the rival is not quietly better at rebuttal than the player is allowed to be.
 *
 * The lead is split around the quotation instead of containing it: both halves are fixed text that
 * exists as a rendered clip, and the quoted span is replayed from what the rival actually said. That
 * keeps the record dynamic without ever asking the voice library for a sentence nobody wrote down.
 */
export interface RebuttalLead {
  id: string
  /** What the lead does to the opponent's case, shown in the builder tooltip. */
  label: string
  before: string
  after: string
}

export const REBUTTAL_LEADS: RebuttalLead[] = [
  { id: 'assumes', label: 'Hand them the burden', before: 'My opponent’s last point —', after: '— assumes the thing it needs to prove.' },
  { id: 'description', label: 'Refuse their framing', before: 'Answering that, their claim that', after: 'is a description, not a defence.' },
  { id: 'mine', label: 'Take their evidence', before: 'They said it, and it is exactly the mechanism', after: 'I am describing.' },
  { id: 'baserate', label: 'Attack the leap', before: 'I will take the last submission seriously, and it', after: 'does not survive the base rate.' },
]

/** The line as it appears on the record, with the rival's own words inside it. */
export function leadText(lead: RebuttalLead, headline: string): string {
  const quote = headline.replace(/[.]$/, '')
  return `${lead.before} "${quote}" ${lead.after}`
}

/** Phrases that read as stalling rather than arguing. */
export const STALL_CUES = ['as we all know', 'without evidence', 'frankly', 'everyone knows', 'i think that', 'kind of', 'sort of', 'to be honest with you']

export const OBJECTION_LINES = [
  'Objection — speculation. Strike it.',
  'Objection — the witness is testifying to a conclusion.',
  'Objection — that is argument by repetition.',
  'Objection — no foundation.',
]

export const CHAIR_INTERRUPT_LINES = [
  'The chair reminds the speaker that this is not the motion.',
  'Order. You have drifted and the clock is running.',
  'Bring it back to the question, or I will cut you off.',
]

export const CROWD_CHEER = ['Murmurs of agreement.', 'Someone in row four stands up.', 'The room turns to look at the other side.', 'Applause from the back benches.']
export const CROWD_BOO = ['Somebody coughs loudly.', 'The room checks their phone.', 'Two neighbours exchange a look.', 'Scattered, unconvincing applause.']
