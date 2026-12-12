# GAVEL — a 3D debate arena battler

Study facts. Equip a briefcase. Hold the floor while someone tries to take it.

GAVEL is a deck-building rhetoric battler: a low-poly 3D arena (React Three Fiber + GSAP)
where the weapon is an argument. You read cards into your archive with finite **Study Time**,
carry a **Briefcase** of facts / fallacy counters / rhetorical styles, then build each speech
from a **Modular Sentence Builder** (stance → premise → equipped fact → tone) or type it free.
A bench scores every speech on topic alignment, fact validity and rebuttal strength, and you
can win three different ways: out-evidence them, bait a fallacy and counter it, or drag the
**Crowd Meter** to an extreme. Climb from the classroom to the world stage.

```bash
npm install
npm run dev        # http://localhost:5177
npm test           # 163 tests, pure logic, no browser needed
npm run typecheck  # tsc -b over src/ and tests/
npm run build      # production bundle into dist/
```

Nothing in the game requires a network. Judging, opponents, motions and progression all run
offline; an LLM bench and a remote transport are optional upgrades behind interfaces.

## The loop

| Phase | Where | What happens |
| --- | --- | --- |
| Study | `ui/Library.tsx` | Spend credits + Study Time to unlock fact/counter/style cards. Research Speed lowers both. |
| Equip | `ui/Briefcase.tsx` | Loadout capped at 8 facts, 4 counters, 2 styles. Only unlocked cards fit. |
| Debate | `ui/Arena.tsx` | Build or type a speech, watch it delivered in real time, interrupt when the rival slips. |
| Judge | `game/judge/*` | Every delivered speech is scored; the verdict moves evidence, composure, crowd. |
| Grow | `game/progression/profile.ts` | Reputation unlocks venue ranks, credits refill the archive, clout ranks you. |

A match is `briefing → speech → reveal → verdict → (speech | interlude) → finished`.
Three win conditions are live at all times (`resolveOutcome` in `game/match/reducer.ts`):
nerve (a seat at 0 composure), the room (`|crowd| ≥ 100`), and the record (most evidence after
`maxRounds`). A tie on the record is decided by the crowd, never by a coin flip.

## Architecture

```
src/
  game/            pure logic — no React, no three, no DOM (except profile persistence)
    types.ts       MatchState, BuiltArgument, JudgeVerdict, Stats, …
    rng.ts         seeded FNV-1a + mulberry32; same seed ⇒ same match
    content/       cards, venues, personas, rhetoric, procedural daily motions, avatars
    match/         state.ts (setup) · reducer.ts (transitions) · compose.ts (sentence builder)
                   request.ts (state → judge request) · ai.ts (OpponentController seam)
    judge/         types.ts · analyze.ts (NLP) · heuristic.ts (local bench) · llm.ts (adapter)
    progression/   profile.ts — persistence, unlock costs, Study Time, match settlement
  state/           store.ts (zustand: screens, profile, draft, notices) · useMatchEngine.ts
  three/           Scene.tsx (Canvas) · Arena.tsx (venue geometry) · Actors.tsx (debaters)
                   CameraRig.tsx (GSAP choreography) · assets/ (manifest-driven GLTF loading)
  ui/              Title · Hub · Library · Briefcase · Wardrobe · Arena (+ hud/Builder, Objection,
                   Beats) · Results
tests/             vitest, node environment: analyze · judge · match · progression · engine · rng
```

Two rules hold the design together:

1. **The reducer is the only thing that mutates a match.** `useMatchEngine` drives the clock,
   asks the bench, asks the opponent, and dispatches actions; it never keeps its own idea of
   "the speech is over". That predicate is derived: `needsScoring(state)` covers finished words,
   a dead clock, and only those interruptions that actually stop a speaker
   (`interruptStopsSpeech`) — an overruled objection hands the floor back rather than stealing
   delivery time.
2. **Nothing about a speech is decided in the UI layer.** The bench sees exactly what the room
   heard: `submit` cuts a speech to the words that fit the remaining clock, so composing for 35
   seconds of a 40-second turn genuinely costs you the tail of your case.

## The two seams

### `OpponentController` — AI today, a networked player later

```ts
interface OpponentController {
  readonly kind: 'ai' | 'remote'
  takeTurn(view: OpponentView): Promise<BuiltArgument>
  considerInterrupt(view: OpponentView, spokenSoFar: string): Promise<InterruptCall | null>
}
```

Both methods receive only public match state (`{ state, seat }`) — never a hidden hand — which
is what makes a remote player a drop-in. `tests/engine.test.ts` proves it with a fake `remote`
controller that is dispatched through the real reducer and produces the same transcript shape as
the AI. To go live, hand the view to your transport and resolve when the opponent acts:

```ts
const remote = (room, seat) => ({
  kind: 'remote',
  takeTurn: (view) => room.request('turn', view.state).then(a => a.argument),
  considerInterrupt: (view, spoken) => room.request('interrupt', { state: view.state, spoken }),
})
```

Colyseus: put `matchReducer` and `judgeRequest` server-side (they are dependency-free TypeScript,
so the same module runs in Node), broadcast `MatchAction`s, and let clients replay them from the
seed. Nakama works the same way via its authoritative match handler. The local AI
(`createAIDebater`) stays useful for solo play and for filling seats.

### `JudgeResolver` — local heuristic today, LLM or server tomorrow

```ts
interface JudgeResolver { id: string; label: string; score(request: JudgeRequest): Promise<JudgeVerdict> }
```

`createResolver(settings)` returns `heuristicJudge` unless `mode === 'llm'`. The local bench is a
real implementation, not a placeholder: stopword-aware tokens with stemming, ten regex fallacy
patterns that quote the offending span, rebuttal/stall/negation cues, numeric density, evidence
grades (`anecdote < survey < study < statute < consensus`), venue admissibility gates, mood
affinity, and self-contradiction detection against the author's own cards.

`createLLMJudge` wraps any OpenAI-compatible chat route, demands a JSON verdict, and **never hard
fails**: a rejected fetch, a 503, an abort, or a body with no JSON falls back to the local bench
and says so in the coaching line. `parseVerdict` trusts the model for judgement (scores, prose,
which fallacies it names) and the local engine for arithmetic — and clamps everything
(evidence 0–40, crowdSwing ±30, rivalComposure 0–45) while filtering invented fallacy names down
to the shared vocabulary.

Configure through `.env.local` (copy `.env.example`):

```bash
VITE_JUDGE=llm
VITE_JUDGE_MODEL=gpt-4o-mini
VITE_JUDGE_PROXY=/api/judge   # preferred: your server holds the credential
```

**A key in any `VITE_*` variable is compiled into the bundle and readable by everyone who loads
the page.** `VITE_JUDGE_API_KEY` exists for local development only. The persisted profile stores
judge settings *without* the key (`Omit<JudgeSettings, 'apiKey'>`), and the environment always
owns the credential at runtime. For a hosted build, run a thin proxy that forwards the same
`messages` body and returns the same verdict shape — `src/game/judge/llm.ts`'s `SYSTEM_PROMPT`
documents the contract the endpoint must satisfy. In multiplayer, judging belongs server-side
anyway: one verdict, applied to both clients.

## Progression, venues, and the tuning constants

`game/content/venues.ts` carries the six ranks and what each one changes about the game, so a
venue is data rather than a separate mode:

| Rank | Venue | Twist |
| --- | --- | --- |
| 1 | High School Classroom | 40s turns, 5 rounds, the chair cuts a drifting speech mid-sentence |
| 2 | Community Hall | crowd swings ×1.65 with volatility 0.62 — the meter drifts between rounds and can win it for you |
| 3 | Corporate Boardroom | 22s turns, 4 rounds, data ×2, anything below survey-grade is discounted, crowd ×0.7 |
| 4 | District Courtroom | standing "Objection!", study-grade minimum, six rounds |
| 5 | Parliament | 28s turns, objections live, crowd ×1.4 and volatility 0.5 — a partisan room |
| 6 | Global Summit | 25s turns, seven rounds, study-grade minimum, data ×1.5 |

`rules.teams`, `rules.filibuster` and `rules.winPaths` are authored per venue but not yet read by
the reducer, so ranks 5–6 currently play as one-on-one with all three win conditions open.

Where to tune:

- `reducer.ts`: `OPENING_FLOOR` (4), `SPOTLIGHT_STREAK` (3), `CROWD_CEILING` (100),
  `CHARS_PER_WORD` (5.6), `SUSTAINED_DAMAGE` (14), the 0.55 evidence discount after a sustained
  objection, and the four-second floor a turn always gets.
- `heuristic.ts`: `MAX_CITED_FACTS` (2 — one carries the turn, one corroborates it),
  `REUSE_DISCOUNT` (0.62, softened by Research Speed so fast researchers pay less for repetition),
  `GRADE_WEIGHT`, and the verbosity floor that separates a claim from an argument.
- `profile.ts`: `STUDY_REGEN_MS` (75s), `STUDY_CAP_BASE`, `STAT_CAP` (12), `EQUIP_LIMITS`,
  and `settleMatch` — losing always pays research time and a little reputation, because a game
  that feeds you only on wins turns the first hard rival into a wall.
- `topics.ts` seeds daily motions from `YYYY-MM-DD`, so every player gets the same motion on the
  same day and a replay can be reproduced from the seed alone.

Character customization (`ui/Wardrobe.tsx` + `game/content/avatars.ts`) is cosmetic plus real
stat effects through `effectiveStats`, gated by rank so tier-2 gear appears at tier 2.

## Assets

`public/assets/manifest.json` maps gameplay roles (`podium`, `judge-bench`, `student-desk`, …)
onto CC0 GLTF files with scale hints, node names and texture references. Every placed object goes
through one component, `three/assets/Prop.tsx`, which prefers the real model and degrades to a
procedural stand-in when a pack has nothing for that role (`gavel`,
`microphone`, `clock`, `whiteboard`, `national-flag`, `scales-of-justice` have no CC0 model in the
downloaded packs, so they are built from primitives via `PROCEDURAL_FOR`). A missing manifest or
an offline pack degrades the *look*, never the game.

Source packs are Kenney.nl and Quaternius low-poly sets, all CC0. Provenance, per-file mapping
and licence text are in **[`public/assets/LICENSES.md`](public/assets/LICENSES.md)** — read it
before redistributing a build.

## Tests

```
tests/analyze.test.ts      tokenizing, stemming, fallacy and cue detection, evidence grading
tests/judge.test.ts        the bench: alignment, validity, rebuttal, mood, venue gates, coaching
tests/match.test.ts        turn shape, clock cuts, interruption semantics, win paths, round cycle
tests/progression.test.ts  Study Time, unlock costs, equip caps, settlement, promotion, history
tests/engine.test.ts       both seams (AI + remote controller, local + LLM judge) and the store
tests/rng.test.ts          determinism
```

Tests run in a node environment against the pure core; `tests/fixtures.ts` builds matches from
fixed seeds so a failure reproduces exactly. `tsconfig.app.json` includes `tests`, so the suites
are typechecked against the implementation and cannot silently drift from a renamed export.

## Publish

```bash
npm run build && npm run pages:publish   # https://pholoshos.github.io/gavel-web/
```

`scripts/publish-pages.mjs` replaces the tree of **pholoshos/gavel-web** with `dist/` and pushes it;
Pages deploys that branch. A branch deploy is used rather than an Actions workflow because
self-authored workflows cannot start on this account while its billing is locked — a branch build
runs on GitHub's own pipeline and needs no runner minutes. Because the build is served under a
project path, `vite.config.ts` sets `base: './'` and every public asset url is prefixed with
`import.meta.env.BASE_URL` rather than starting at `/`.

## Not in this slice

- No Colyseus/Nakama server is shipped — the authoritative duel runs in the existing Express app,
  on the same reducer this repo builds, reached through the `/gavel` socket namespace.
- No voice input, no moderation pipeline.
- The Daily Motion is deterministic per date rather than server-curated.
