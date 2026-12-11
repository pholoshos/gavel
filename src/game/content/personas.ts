import type { Stats, Tone } from '../types'

/**
 * Rival personalities. The numbers here are the difficulty curve: `fallacyProne` decides
 * how often a rival hands you a bait, `aggression` decides how fast they interrupt you,
 * `rigour` decides how well they pick facts that actually fit the motion.
 */
export interface Persona {
  id: string
  name: string
  title: string
  /** Which venue tiers this rival is drawn from. */
  tiers: number[]
  stats: Stats
  tone: Tone
  aggression: number
  rigour: number
  flair: number
  fallacyProne: number
  adaptivity: number
  /** Loadout budget: how many facts and counters a rival may carry at this tier. */
  budget: { facts: number; counters: number }
  quips: string[]
}

export const PERSONAS: Persona[] = [
  {
    id: 'dani', name: 'Dani Okonkwo', title: 'Club Captain', tiers: [1],
    stats: { logic: 3, charisma: 4, composure: 3, research: 2 }, tone: 'witty',
    aggression: 0.2, rigour: 0.3, flair: 0.6, fallacyProne: 0.4, adaptivity: 0.3,
    budget: { facts: 4, counters: 1 },
    quips: ['I have done this three times this term.', 'You are doing the thing where you talk loudly.', 'Fine. My turn.'],
  },
  {
    id: 'marco', name: 'Marco Reyes', title: 'Captain of the Opposed', tiers: [1, 2],
    stats: { logic: 4, charisma: 3, composure: 5, research: 3 }, tone: 'aggressive',
    aggression: 0.55, rigour: 0.4, flair: 0.35, fallacyProne: 0.3, adaptivity: 0.35,
    budget: { facts: 5, counters: 2 },
    quips: ['Say that again, slower.', 'I have notes. I always have notes.', 'The room got quieter, did it not?'],
  },
  {
    id: 'bea', name: 'Beatrice Aldridge', title: 'Residents Organizer', tiers: [2],
    stats: { logic: 5, charisma: 6, composure: 4, research: 4 }, tone: 'emotional',
    aggression: 0.35, rigour: 0.45, flair: 0.8, fallacyProne: 0.25, adaptivity: 0.65,
    budget: { facts: 5, counters: 2 },
    quips: ['I have knocked on every door on this street.', 'Numbers. Yes. And people?', 'You are new here. That shows.'],
  },
  {
    id: 'hollis', name: 'Hollis Vane', title: 'Consultant', tiers: [3],
    stats: { logic: 7, charisma: 4, composure: 6, research: 6 }, tone: 'empirical',
    aggression: 0.45, rigour: 0.85, flair: 0.25, fallacyProne: 0.1, adaptivity: 0.5,
    budget: { facts: 6, counters: 2 },
    quips: ['Let me put that in a footnote.', 'I modelled this before lunch.', 'Your premise is a vibe.'],
  },
  {
    id: 'ima', name: 'Ima Sørensen', title: 'Chief of Staff', tiers: [3, 4],
    stats: { logic: 6, charisma: 6, composure: 7, research: 6 }, tone: 'measured',
    aggression: 0.3, rigour: 0.7, flair: 0.55, fallacyProne: 0.15, adaptivity: 0.8,
    budget: { facts: 6, counters: 3 },
    quips: ['I will not repeat that back to you.', 'Careful. There is a record.', 'We can do this quietly or expensively.'],
  },
  {
    id: 'rashid', name: 'Rashid Khoury', title: 'Junior Counsel', tiers: [4],
    stats: { logic: 8, charisma: 5, composure: 7, research: 8 }, tone: 'academic',
    aggression: 0.7, rigour: 0.9, flair: 0.35, fallacyProne: 0.08, adaptivity: 0.6,
    budget: { facts: 7, counters: 3 },
    quips: ['Learned friend, that is a conclusion.', 'I have the paragraph. Do you?', 'My objection is procedural and it is fatal.'],
  },
  {
    id: 'yuki', name: 'Yuki Tanaka', title: 'Prosecutor', tiers: [4, 5],
    stats: { logic: 8, charisma: 7, composure: 6, research: 7 }, tone: 'aggressive',
    aggression: 0.85, rigour: 0.8, flair: 0.6, fallacyProne: 0.12, adaptivity: 0.55,
    budget: { facts: 7, counters: 4 },
    quips: ['I will take that. All of it.', 'You hesitated. The jury noticed.', 'Next witness. It is you.'],
  },
  {
    id: 'eoin', name: 'Eoin Mbeki', title: 'Backbencher', tiers: [5],
    stats: { logic: 7, charisma: 9, composure: 6, research: 7 }, tone: 'emotional',
    aggression: 0.5, rigour: 0.6, flair: 0.9, fallacyProne: 0.3, adaptivity: 0.75,
    budget: { facts: 7, counters: 3 },
    quips: ['Order! I have the floor.', 'My honourable friend is lying beautifully.', 'The galleries are listening.'],
  },
  {
    id: 'sol', name: 'Ambassador Sol Ferreira', title: 'Diplomat', tiers: [6],
    stats: { logic: 9, charisma: 8, composure: 9, research: 9 }, tone: 'measured',
    aggression: 0.4, rigour: 0.95, flair: 0.7, fallacyProne: 0.05, adaptivity: 0.9,
    budget: { facts: 8, counters: 4 },
    quips: ['My delegation will not raise its voice.', 'That sentence will be quoted against you.', 'We disagree politely and completely.'],
  },
  {
    id: 'nadia', name: 'Minister Nadia Sowande', title: 'World Leader', tiers: [6],
    stats: { logic: 9, charisma: 10, composure: 8, research: 10 }, tone: 'witty',
    aggression: 0.65, rigour: 0.9, flair: 0.95, fallacyProne: 0.1, adaptivity: 0.95,
    budget: { facts: 8, counters: 4 },
    quips: ['I have signed worse things than this.', 'Translation is catching up with you.', 'Charming. Wrong, but charming.'],
  },
]

export const personaById = (id: string): Persona | undefined => PERSONAS.find((p) => p.id === id)

export function rivalsForTier(tier: number): Persona[] {
  return PERSONAS.filter((p) => p.tiers.includes(tier))
}
