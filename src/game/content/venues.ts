import type { EvidenceGrade, WinPath } from '../types'

export interface VenueRules {
  /** Seconds on a speaker's clock before the chair cuts them off. */
  turnSeconds: number
  rounds: number
  /** Random crowd drift per round, 0..1. */
  crowdVolatility: number
  /** Multiplies the evidentiary value of high-grade facts. */
  dataWeight: number
  /** Evidence below this grade is inadmissible, if set. */
  minGrade: EvidenceGrade | null
  /** "Objection!" interrupts are permitted. */
  objections: boolean
  /** The chair cuts off speakers who drift off-topic. */
  chairInterrupts: boolean
  /** Crowd swings are amplified against raw evidence. */
  crowdWeight: number
  /** Team chambers, declared but not yet playable in this build. */
  teams: boolean
  filibuster: boolean
  winPaths: WinPath[]
}

export interface Palette {
  floor: string
  wall: string
  trim: string
  key: string
  fill: string
  rim: string
  fog: string
  accent: string
}

export interface Venue {
  tier: number
  id: string
  name: string
  place: string
  /** Career titles awarded as the player clears the venue. */
  titles: [string, string]
  twist: string
  blurb: string
  /** Reputation needed to enter. */
  unlockRep: number
  /** True when the mechanics in `rules` are live in this build. */
  playable: boolean
  /** Studies screen copy for what is still on the roadmap. */
  staged: string[]
  rules: VenueRules
  palette: Palette
  /** Prop ids the arena builder requests from the asset manifest. */
  props: string[]
}

export const VENUES: Venue[] = [
  {
    tier: 1,
    id: 'classroom',
    name: 'Room 14',
    place: 'Northgate High — Debate Club',
    titles: ['Student', 'Club Captain'],
    twist: 'Basic arguments. The teacher cuts you off the moment you drift off-topic.',
    blurb:
      'Folding chairs, a whiteboard nobody erased, and thirty classmates who will absolutely heckle you. Learn to stay on the motion.',
    unlockRep: 0,
    playable: true,
    staged: [],
    rules: {
      turnSeconds: 40,
      rounds: 5,
      crowdVolatility: 0.18,
      dataWeight: 1,
      minGrade: null,
      objections: false,
      chairInterrupts: true,
      crowdWeight: 1,
      teams: false,
      filibuster: false,
      winPaths: ['evidence', 'crowd', 'composure'],
    },
    palette: {
      floor: '#8d6b4f',
      wall: '#dcd6c8',
      trim: '#4b5563',
      key: '#fff2d8',
      fill: '#9fb6d4',
      rim: '#ffd9a0',
      fog: '#e8e2d4',
      accent: '#e0644b',
    },
    props: ['lecture-desk', 'student-desk', 'podium', 'whiteboard', 'bookshelf', 'clock', 'flag', 'chair'],
  },
  {
    tier: 2,
    id: 'community-hall',
    name: 'Community Hall',
    place: 'Ward 9 — Residents Association',
    titles: ['Local Activist', 'Organizer'],
    twist: 'A volatile crowd: your numbers swing hard every round and mood decides the room.',
    blurb:
      'Instant coffee, a broken microphone, neighbours with grudges. Evidence loses to a room that feels heard.',
    unlockRep: 320,
    playable: true,
    staged: [],
    rules: {
      turnSeconds: 35,
      rounds: 5,
      crowdVolatility: 0.62,
      dataWeight: 0.85,
      minGrade: null,
      objections: false,
      chairInterrupts: false,
      crowdWeight: 1.65,
      teams: false,
      filibuster: false,
      winPaths: ['evidence', 'crowd', 'composure'],
    },
    palette: {
      floor: '#7a7268',
      wall: '#c9c1b4',
      trim: '#6d4c3f',
      key: '#ffe9c4',
      fill: '#b8c6d8',
      rim: '#ffb37a',
      fog: '#d8d2c6',
      accent: '#3f8f6d',
    },
    props: ['folding-chair', 'podium', 'microphone', 'banner', 'coffee-urn', 'speaker', 'clock'],
  },
  {
    tier: 3,
    id: 'boardroom',
    name: 'The Boardroom',
    place: 'Meridian Tower — 41st Floor',
    titles: ['Executive', 'Consultant'],
    twist: 'Strict clock. Figures carry double weight, anecdotes carry almost none.',
    blurb:
      'Glass, chrome, and a quarterly number everyone pretends they understand. Bring data or bring silence.',
    unlockRep: 900,
    playable: true,
    staged: [],
    rules: {
      turnSeconds: 22,
      rounds: 4,
      crowdVolatility: 0.1,
      dataWeight: 2,
      minGrade: 'survey',
      objections: false,
      chairInterrupts: true,
      crowdWeight: 0.7,
      teams: false,
      filibuster: false,
      winPaths: ['evidence', 'composure'],
    },
    palette: {
      floor: '#2f3540',
      wall: '#3b424f',
      trim: '#c9a227',
      key: '#e8f1ff',
      fill: '#7f8ea8',
      rim: '#9fd8ff',
      fog: '#20242c',
      accent: '#c9a227',
    },
    props: ['conference-table', 'exec-chair', 'screen', 'podium', 'water-carafe', 'skyscraper-window'],
  },
  {
    tier: 4,
    id: 'district-court',
    name: 'District Court',
    place: 'Hall of Justice — Courtroom 3B',
    titles: ['Junior Lawyer', 'Prosecutor'],
    twist: 'Rules of evidence bite hard, and "Objection!" interrupts unlock.',
    blurb:
      'Mahogany, gravitas, and a registrar who will strike anything you cannot source. Counter a fallacy and watch composure bleed.',
    unlockRep: 2200,
    playable: true,
    staged: ['Jury bias meter'],
    rules: {
      turnSeconds: 30,
      rounds: 6,
      crowdVolatility: 0.22,
      dataWeight: 1.35,
      minGrade: 'study',
      objections: true,
      chairInterrupts: true,
      crowdWeight: 0.85,
      teams: false,
      filibuster: false,
      winPaths: ['evidence', 'composure', 'crowd'],
    },
    palette: {
      floor: '#4a2f22',
      wall: '#6b4a33',
      trim: '#c8a76a',
      key: '#ffe6bb',
      fill: '#8a7f70',
      rim: '#ffcf7a',
      fog: '#2b1d15',
      accent: '#8b1e3f',
    },
    props: ['bench', 'witness-stand', 'gavel', 'flag', 'bookshelf', 'podium', 'jury-box', 'clock'],
  },
  {
    tier: 5,
    id: 'parliament',
    name: 'The Chamber',
    place: 'National Parliament',
    titles: ['Politician', 'Senator'],
    twist: '2v2 team debates, coalition swaying and filibuster mechanics.',
    blurb:
      'Green benches, shouting matches, and a division bell. Coalition partners abandon you faster than facts do.',
    unlockRep: 5200,
    playable: false,
    staged: ['2v2 team seating', 'Coalition swaying', 'Filibuster clock'],
    rules: {
      turnSeconds: 28,
      rounds: 6,
      crowdVolatility: 0.5,
      dataWeight: 1.1,
      minGrade: null,
      objections: true,
      chairInterrupts: true,
      crowdWeight: 1.4,
      teams: true,
      filibuster: true,
      winPaths: ['evidence', 'crowd', 'composure'],
    },
    palette: {
      floor: '#2b1a12',
      wall: '#40261a',
      trim: '#b8912f',
      key: '#ffd9a0',
      fill: '#7d6a55',
      rim: '#ffb04a',
      fog: '#1c1109',
      accent: '#1f4d3f',
    },
    props: ['bench', 'podium', 'flag', 'table', 'gallery', 'chandelier'],
  },
  {
    tier: 6,
    id: 'global-summit',
    name: 'Global Summit',
    place: 'UN Assembly — General Hall',
    titles: ['Diplomat', 'World Leader'],
    twist: 'Geopolitical stakes with multiple simultaneous win conditions.',
    blurb:
      'Simultaneous translation, three clocks, and a room where a single sentence can move markets.',
    unlockRep: 11000,
    playable: false,
    staged: ['Simultaneous translation lag', 'Bloc voting', 'Sanctions pressure track'],
    rules: {
      turnSeconds: 25,
      rounds: 7,
      crowdVolatility: 0.35,
      dataWeight: 1.5,
      minGrade: 'study',
      objections: true,
      chairInterrupts: true,
      crowdWeight: 1.2,
      teams: true,
      filibuster: false,
      winPaths: ['evidence', 'crowd', 'composure', 'decision'],
    },
    palette: {
      floor: '#dfe6ee',
      wall: '#cfd8e3',
      trim: '#5b8cc8',
      key: '#f2f8ff',
      fill: '#a9c6e8',
      rim: '#7fd8ff',
      fog: '#dbe6f2',
      accent: '#009edb',
    },
    props: ['desk', 'microphone', 'flag', 'screen', 'podium', 'gallery'],
  },
]

export const VENUE_BY_TIER: Record<number, Venue> = Object.fromEntries(
  VENUES.map((v) => [v.tier, v]),
)

export function venueById(id: string): Venue | undefined {
  return VENUES.find((v) => v.id === id)
}

/** Highest venue the player's reputation has opened. */
export function highestUnlocked(reputation: number): Venue {
  let best = VENUES[0]
  for (const v of VENUES) {
    if (reputation >= v.unlockRep) best = v
  }
  return best
}
