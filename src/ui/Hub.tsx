import { useGavel, type Screen } from '../state/store'
import { rankLabel, studyCap, titleFor } from '../game/progression/profile'
import { STAT_CAP } from '../game/progression/profile'
import { highestUnlocked } from '../game/content/venues'
import { VENUES } from '../game/content/venues'
import { motionCountForTier } from '../game/content/topics'
import { generateMotion } from '../game/content/topics'
import { Panel, VenueRules } from './bits'
import { Library } from './Library'
import { Briefcase } from './Briefcase'
import { Wardrobe } from './Wardrobe'
import { VoiceControls } from './Voice'
import { OnlineDeck } from './Online'

const TABS: { id: Screen; label: string; hint: string }[] = [
  { id: 'venues', label: 'Venues', hint: 'Where you argue and what the room is for' },
  { id: 'library', label: 'Library', hint: 'Spend Study Time to read cards into the archive' },
  { id: 'briefcase', label: 'Briefcase', hint: 'What you actually carry to the floor' },
  { id: 'wardrobe', label: 'Wardrobe', hint: 'Suits, frames, cases and bodies' },
  { id: 'stats', label: 'Physique', hint: 'Logic, Charisma, Composure, Research Speed' },
]

export function Hub() {
  const screen = useGavel((s) => s.screen)
  const setScreen = useGavel((s) => s.setScreen)
  return (
    <div className="screen screen--hub">
      <ProfileHeader />
      <nav className="tabs">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`tab ${screen === tab.id ? 'tab--on' : ''}`}
            aria-current={screen === tab.id ? 'page' : undefined}
            onClick={() => setScreen(tab.id)}
            title={tab.hint}
          >
            {tab.label}
          </button>
        ))}
      </nav>
      {screen === 'venues' ? <Venues /> : null}
      {screen === 'library' ? <Library /> : null}
      {screen === 'briefcase' ? <Briefcase /> : null}
      {screen === 'wardrobe' ? <Wardrobe /> : null}
      {screen === 'stats' ? <Physique /> : null}
    </div>
  )
}

function ProfileHeader() {
  const profile = useGavel((s) => s.profile)
  const study = useGavel((s) => s.study)
  const setScreen = useGavel((s) => s.setScreen)
  const rank = highestUnlocked(profile.reputation)
  const next = VENUES.find((v) => v.tier === rank.tier + 1)

  return (
    <header className="phead">
      <div className="phead__who">
        <p className="phead__name">{profile.name}</p>
        <p className="phead__title">
          {titleFor(profile)} · {rankLabel(profile.clout)}
        </p>
      </div>
      <dl className="phead__stats">
        <div>
          <dt>Reputation</dt>
          <dd>
            {profile.reputation}
            {next ? <span className="phead__sub"> / {next.unlockRep} for {next.name}</span> : null}
          </dd>
        </div>
        <div>
          <dt>Clout</dt>
          <dd>{profile.clout}</dd>
        </div>
        <div>
          <dt>Credits</dt>
          <dd>{profile.credits}</dd>
        </div>
        <div>
          <dt>Study Time</dt>
          <dd>
            {Math.min(study, studyCap(profile.stats.research))}
            <span className="phead__sub"> / {studyCap(profile.stats.research)}</span>
          </dd>
        </div>
        <div>
          <dt>Logic</dt>
          <dd>{profile.stats.logic}</dd>
        </div>
        <div>
          <dt>Charisma</dt>
          <dd>{profile.stats.charisma}</dd>
        </div>
        <div>
          <dt>Composure</dt>
          <dd>{profile.stats.composure}</dd>
        </div>
        <div>
          <dt>Research</dt>
          <dd>{profile.stats.research}</dd>
        </div>
      </dl>
      {profile.statPoints > 0 ? (
        <button type="button" className="btn btn--tiny btn--pulse" onClick={() => setScreen('stats')}>
          {profile.statPoints} point{profile.statPoints > 1 ? 's' : ''} unspent
        </button>
      ) : null}
    </header>
  )
}

function Venues() {
  const profile = useGavel((s) => s.profile)
  const startMatch = useGavel((s) => s.startMatch)
  const unlocked = highestUnlocked(profile.reputation).tier

  return (
    <div className="venues">
      <OnlineDeck />
      {VENUES.map((venue) => {
        const open = venue.tier <= unlocked
        const motion = open ? generateMotion(venue.tier) : null
        return (
          <article key={venue.id} className={`venue ${venue.tier === unlocked ? 'venue--now' : ''} ${open ? '' : 'venue--lock'}`}>
            <header>
              <span className="venue__tier">Rank {venue.tier}</span>
              <h3>{venue.name}</h3>
              <p className="venue__place">{venue.place}</p>
            </header>
            <p className="venue__blurb">{venue.blurb}</p>
            <p className="venue__twist">{venue.twist}</p>
            {open ? <VenueRules venue={venue} /> : null}
            {motion ? (
              <p className="venue__motion">
                <span>Today, in this room</span>
                <strong>“{motion.title}”</strong>
                <em>{motionCountForTier(venue.tier)} distinct motions rotate here — a new one every day, the same one for everyone.</em>
              </p>
            ) : (
              <p className="venue__locknote">
                Sealed until {venue.unlockRep} reputation. You are on {profile.reputation}.
              </p>
            )}
            <ul className="venue__staged">
              {venue.staged.length ? <li>In the works: {venue.staged.join(' · ')}</li> : null}
            </ul>
            <footer>
              <button type="button" className="btn btn--major" disabled={!open} onClick={() => startMatch(venue.tier)}>
                {open ? 'Take the floor' : 'Locked'}
              </button>
            </footer>
          </article>
        )
      })}
    </div>
  )
}

const STAT_COPY: { key: 'logic' | 'charisma' | 'composure' | 'research'; what: string }[] = [
  { key: 'logic', what: 'Multiplies every point of evidence the bench enters for you, and sharpens counters.' },
  { key: 'charisma', what: 'Lifts delivery and moves the crowd. A polished speaker also makes the other side sweat.' },
  { key: 'composure', what: 'Your starting nerve pool, how fast the room hears you, and how long you survive a bad run.' },
  { key: 'research', what: 'Study Time refills faster, the pool is bigger, unlocks are cheaper, and reused facts read less stale.' },
]

function Physique() {
  const profile = useGavel((s) => s.profile)
  const raiseStat = useGavel((s) => s.raiseStat)

  return (
    <div className="physique">
      <Panel title="Training" kicker="Earned by winning on the crowd, or by clearing a rank you have not beaten before">
        <div className="physique__grid">
          {STAT_COPY.map((stat) => (
            <div key={stat.key} className="stat">
              <div className="stat__top">
                <h3>{stat.key === 'research' ? 'Research Speed' : stat.key[0].toUpperCase() + stat.key.slice(1)}</h3>
                <span className="stat__val">
                  {profile.stats[stat.key]}
                  <em>/{STAT_CAP}</em>
                </span>
              </div>
              <p>{stat.what}</p>
              <div className="stat__pips">
                {Array.from({ length: STAT_CAP }, (_, i) => (
                  <span key={i} className={i < profile.stats[stat.key] ? 'pip pip--on' : 'pip'} />
                ))}
              </div>
              <button
                type="button"
                className="btn btn--tiny"
                disabled={profile.statPoints <= 0 || profile.stats[stat.key] >= STAT_CAP}
                onClick={() => raiseStat(stat.key)}
              >
                Train
              </button>
            </div>
          ))}
        </div>
        <p className="physique__left">
          {profile.statPoints} training point{profile.statPoints === 1 ? '' : 's'} unspent.
        </p>
      </Panel>

      <Panel title="The bench and the cast" kicker="Written lines, rendered voices">
        <p className="prose">
          One deterministic reader scores every speech: it stems tokens, overlaps them against the motion,
          runs ten fallacy patterns and quotes the offending span back to you. Its ruling is then looked up
          rather than generated — each verdict collapses into one response, and that response is a written
          line the Chair says the same way every time. Nothing leaves this tab, and no match waits on a network.
        </p>
        <VoiceControls />
        <p className="prose prose--small">
          Voices are ElevenLabs ids in <code>src/game/content/voices.ts</code>, rendered to{' '}
          <code>public/assets/voice/</code> by <code>npm run voice</code>. The key is read by the render
          script from the environment and never enters the bundle; a clip that does not exist yet is spoken
          by your browser instead of failing.
        </p>
      </Panel>
    </div>
  )
}
