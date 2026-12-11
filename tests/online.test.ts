import { describe, expect, it, vi } from 'vitest'

/**
 * The online contract, tested on the client side.
 *
 * The server decides an online match, so most of the assertions here are negative: nothing in this tab may
 * move a match state, mint a result, or trust a chair it guessed at. Each one checks that a button produced an
 * *intent* and left `match` exactly as the last snapshot delivered it — which is the difference between a
 * client and an opponent with a grudge.
 *
 * The transport is stubbed rather than connected, so the socket module's own behaviour is exercised too: the
 * revision guard that keeps a late push from overwriting a state this tab already moved past.
 */

const backing = new Map<string, string>()
const rooms = new Map<string, string>()
const storageStub = {
  getItem: (key: string) => backing.get(key) ?? null,
  setItem: (key: string, value: string) => backing.set(key, value),
  removeItem: (key: string) => backing.delete(key),
}
vi.stubGlobal('localStorage', storageStub)
vi.stubGlobal('window', {
  localStorage: storageStub,
  sessionStorage: {
    getItem: (key: string) => rooms.get(key) ?? null,
    setItem: (key: string, value: string) => rooms.set(key, value),
    removeItem: (key: string) => rooms.delete(key),
  },
  setTimeout: (...args: Parameters<typeof setTimeout>) => setTimeout(...args),
  clearTimeout: (...args: Parameters<typeof clearTimeout>) => clearTimeout(...args),
  setInterval: (...args: Parameters<typeof setInterval>) => setInterval(...args),
  clearInterval: (...args: Parameters<typeof clearInterval>) => clearInterval(...args),
})

type Ack = { ok: boolean; snapshot?: Record<string, unknown> }

const wire = vi.hoisted(() => ({
  sent: [] as { event: string; payload: Record<string, unknown> }[],
  pushes: new Map<string, (snap: unknown) => void>(),
  status: null as ((state: 'up' | 'down') => void) | null,
  ack: (() => ({ ok: false })) as (event: string, payload: Record<string, unknown>) => Ack,
}))

/** The REST twins are stubbed so a dropped socket can be asserted without a request leaving the process. */
const fallback = vi.hoisted(() => ({
  calls: [] as string[],
  answer: null as null | { ok: boolean; profile?: Record<string, unknown>; message?: string },
  account: null as null | { profile?: Record<string, unknown> },
}))

vi.mock('../src/net/socket', () => ({
  PUSHES: ['gavel:lobby', 'gavel:start', 'gavel:state', 'gavel:ended'],
  connect: () => {},
  disconnect: () => {},
  connected: () => true,
  on: (event: string, cb: (snap: unknown) => void) => wire.pushes.set(event, cb),
  onStatus: (cb: (state: 'up' | 'down') => void) => { wire.status = cb },
  send: async (event: string, payload: Record<string, unknown> = {}) => {
    wire.sent.push({ event, payload })
    return wire.ack(event, payload)
  },
}))

vi.mock('../src/net/api', () => ({
  ServerError: class ServerError extends Error {},
  signedIn: () => true,
  adoptToken: () => {},
  signOut: () => {},
  fetchAccount: async () => fallback.account,
  createDuel: async () => null,
  quickDuel: async () => null,
  joinDuel: async () => null,
  readyDuel: async () => null,
  sendAction: async () => null,
  sendProgress: async (action: { kind?: string }) => {
    fallback.calls.push(`progress:${action?.kind ?? '?'}`)
    const answer = fallback.answer
    if (answer && !answer.ok) {
      throw Object.assign(new Error(answer.message ?? 'The ledger refused.'), {
        name: 'ServerError',
        status: 400,
        body: { success: false, error: answer.message, profile: answer.profile },
      })
    }
    return { success: true, ok: true, message: answer?.message ?? '', profile: answer?.profile }
  },
  fetchMatch: async (ref: string) => {
    fallback.calls.push(`state:${ref}`)
    return null
  },
}))

const { useGavel, setOnlinePort } = await import('../src/state/store')
const { makeFixture, argument } = await import('./fixtures')
const { matchReducer } = await import('../src/game/match/reducer')
const { createProfile } = await import('../src/game/progression/profile')
const remote = await import('../src/net/remote')

interface Sent {
  submit: unknown[]
  object: unknown[]
  dismiss: number
  next: number
  draft: unknown[]
  resign: number
  leave: number
  progress: unknown[]
}

function fakePort(): Sent {
  const calls: Sent = { submit: [], object: [], dismiss: 0, next: 0, draft: [], resign: 0, leave: 0, progress: [] }
  setOnlinePort({
    submit: (a) => calls.submit.push(a),
    object: (counterId, fallacy) => calls.object.push({ counterId, fallacy }),
    dismiss: () => { calls.dismiss += 1 },
    next: () => { calls.next += 1 },
    draft: (d) => calls.draft.push(d),
    resign: () => { calls.resign += 1 },
    leave: () => { calls.leave += 1 },
    progress: (a) => calls.progress.push(a),
  })
  return calls
}

/** A match the server has already opened, delivered the way a snapshot arrives. */
function seated(tier = 1, over: Record<string, unknown> = {}) {
  const state = matchReducer(makeFixture(tier, `online:test:${tier}`).state, { type: 'begin' })
  apply(snapshot(state, 'home', 4, tier, over))
  return state
}

function apply(snapshotBody: Record<string, unknown>): void {
  useGavel.getState().applyRemote(snapshotBody as never)
}

/** The same chair and room with a different state under it, which is all a push or an ack varies. */
function snapshot(
  state: unknown,
  you: 'home' | 'away',
  revision: number,
  tier = useGavel.getState().venue.tier,
  over: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: 'match-1',
    code: 'ABC123',
    status: 'live',
    tier,
    revision,
    deadlineAt: null,
    seats: { home: { name: 'Ada Voss', ready: true }, away: { name: 'Bram Cole', ready: true } },
    motion: (state as { motion?: unknown })?.motion ?? null,
    state,
    summary: null,
    winner: null,
    closedReason: null,
    you,
    payout: null,
    ...over,
  }
}

const SPEECH = 'The queue data is public and the harm is not, so the policy has already been decided against us.'

describe('an online tab is a witness, not a referee', () => {
  it('refuses a local reducer dispatch once the server holds the match', () => {
    fakePort()
    seated()
    const held = useGavel.getState().match
    expect(held).not.toBeNull()
    useGavel.getState().act({ type: 'dismiss' })
    useGavel.getState().act({ type: 'resign', by: 'home' })
    useGavel.getState().act({ type: 'tick', dt: 30 })
    expect(useGavel.getState().match).toBe(held)
  })

  it('turns the send button into an intent and keeps the snapshot untouched', () => {
    const calls = fakePort()
    seated()
    const before = useGavel.getState().match
    useGavel.getState().setDraft({ mode: 'free', freeText: SPEECH })
    useGavel.getState().sendDraft()
    expect(calls.submit).toHaveLength(1)
    expect((calls.submit[0] as { text: string }).text).toContain('queue data is public')
    expect(useGavel.getState().match).toBe(before)
  })

  it('only lets the chair the server opened speak', () => {
    const calls = fakePort()
    const state = seated()
    useGavel.getState().setDraft({ mode: 'free', freeText: SPEECH })
    // Seated opposite the opening chair, the send button is inert rather than queued and played late.
    apply(snapshot(state, state.active === 'home' ? 'away' : 'home', 8, 1))
    useGavel.getState().sendDraft()
    expect(calls.submit).toHaveLength(0)

    apply(snapshot(state, state.active, 9, 1))
    useGavel.getState().sendDraft()
    expect(calls.submit).toHaveLength(1)
  })

  it('sends an objection only from the chair that is listening', () => {
    const calls = fakePort()
    const fixture = makeFixture(4, 'online:object')
    const spoken = matchReducer(matchReducer(fixture.state, { type: 'begin' }), {
      type: 'submit',
      argument: argument({ seat: fixture.state.roundOpener, text: SPEECH }),
    })
    expect(spoken.phase).toBe('reveal')
    const listener = spoken.active === 'home' ? 'away' : 'home'

    apply(snapshot(spoken, spoken.active, 5, 4))
    useGavel.getState().raiseObjection('c-herring', 'red-herring')
    expect(calls.object).toHaveLength(0)

    apply(snapshot(spoken, listener, 6, 4))
    useGavel.getState().raiseObjection('c-herring', 'red-herring')
    expect(calls.object).toEqual([{ counterId: 'c-herring', fallacy: 'red-herring' }])
    expect(useGavel.getState().match).toBe(spoken)
  })

  it('settles from the payout the server addressed to this chair alone', () => {
    fakePort()
    const profile = createProfile('Ada Voss')
    const result = {
      motionId: 'm',
      won: true,
      path: 'evidence' as const,
      rounds: 2,
      reputation: 91,
      clout: 14,
      credits: 74,
      at: new Date().toISOString(),
    }
    const paid = { ...profile, reputation: profile.reputation + 91 }
    const finished = { ...makeFixture(4, 'online:end').state, phase: 'finished' as const, winner: 'home' as const }

    apply({
      id: 'match-1',
      code: 'ABC123',
      status: 'finished',
      tier: 4,
      revision: 9,
      deadlineAt: null,
      seats: { home: { name: 'Ada Voss', ready: true }, away: { name: 'Bram Cole', ready: true } },
      motion: finished.motion,
      state: finished,
      summary: { path: 'evidence', rounds: 2, crowd: 12 },
      winner: 'home',
      closedReason: null,
      you: 'home',
      payout: {
        won: true,
        result,
        breakdown: { reputation: 91, credits: 74, clout: 14, study: 0, statPoint: true },
        promoted: null,
        profile: paid,
      },
    })

    const state = useGavel.getState()
    expect(state.mode).toBe('online')
    expect(state.online.status).toBe('ended')
    expect(state.settle?.result).toBe(result)
    expect(state.profile.reputation).toBe(paid.reputation)
    expect(JSON.parse(backing.get('gavel.profile.v2') || '{}').reputation).toBe(paid.reputation)
  })

  it('takes a card back out of the briefcase, which is the same toggle as putting one in', () => {
    const calls = fakePort()
    const starter = createProfile('Ada Voss')
    expect(starter.loadout.factIds).toContain('f1-hallway')
    useGavel.setState({ profile: starter, mode: 'solo' })

    useGavel.getState().equip('f1-hallway')
    expect(useGavel.getState().profile.loadout.factIds).not.toContain('f1-hallway')
    expect(useGavel.getState().notice ?? '').not.toContain('did not fit')
    expect(calls.progress).toEqual([{ kind: 'equip', cardId: 'f1-hallway' }])

    useGavel.getState().equip('f1-hallway')
    expect(useGavel.getState().profile.loadout.factIds).toContain('f1-hallway')
  })

  it('returns to solo play when the player stands up', () => {
    const calls = fakePort()
    seated()
    expect(useGavel.getState().mode).toBe('online')
    useGavel.getState().leaveArena()
    expect(calls.leave).toBe(1)
    expect(useGavel.getState().mode).toBe('solo')
    expect(useGavel.getState().online.code).toBeNull()
    expect(useGavel.getState().online.status).toBe('off')
  })
})

describe('the transport, not the tab, decides the match', () => {
  const begun = () => matchReducer(makeFixture(1, 'online:wire').state, { type: 'begin' })
  const spoke = (state: ReturnType<typeof begun>) =>
    matchReducer(state, { type: 'submit', argument: argument({ seat: state.active, text: SPEECH }) })
  const settled = () => new Promise((r) => setTimeout(r, 0))

  it('wires the buttons to a socket intent and adopts the ack as the truth', async () => {
    remote.installRemote()
    const state = begun()
    apply(snapshot(state, state.active, 3, 1))

    wire.ack = () => ({ ok: true, snapshot: snapshot(spoke(state), state.active, 4, 1) })
    useGavel.getState().setDraft({ mode: 'free', freeText: SPEECH })
    useGavel.getState().sendDraft()
    expect(wire.sent.map((m) => m.event)).toContain('gavel:submit')

    await settled()
    expect(useGavel.getState().online.revision).toBe(4)
    expect(useGavel.getState().match?.phase).toBe('reveal')
  })

  it('drops a push that arrived after the state it described', () => {
    const late = begun()
    const push = wire.pushes.get('gavel:state')
    expect(push).toBeTypeOf('function')
    push?.(snapshot(late, late.active, 2, 1))
    expect(useGavel.getState().online.revision).toBe(4)

    push?.(snapshot(spoke(late), late.active, 5, 1))
    expect(useGavel.getState().online.revision).toBe(5)
    expect(useGavel.getState().match?.phase).toBe('reveal')
  })

  it('holds the chair across a dropped wire and asks the room for the truth on the way back', async () => {
    wire.ack = () => ({ ok: false })
    const state = begun()
    wire.pushes.get('gavel:state')?.(snapshot(state, state.active, 6, 1))
    expect(rooms.get('gavel.room')).toBe('ABC123')

    wire.status?.('down')
    expect(useGavel.getState().online.error).toContain('held')

    wire.status?.('up')
    await settled()
    expect(wire.sent.map((m) => m.event)).toContain('gavel:state')
    expect(fallback.calls).toContain('state:ABC123')
  })

  it('forgets the room on the way out and leaves the tab solo', async () => {
    await remote.leaveRoom()
    expect(rooms.has('gavel.room')).toBe(false)
    expect(wire.sent.map((m) => m.event)).toContain('gavel:leave')
    expect(useGavel.getState().online.status).toBe('off')

    const before = wire.sent.length
    useGavel.getState().act({ type: 'dismiss' })
    expect(wire.sent.length).toBe(before)
  })
})

describe('a signed-in tab spends on the ledger, not on its own copy', () => {
  const flush = () => new Promise((r) => setTimeout(r, 0))
  const ledger = (over: Record<string, unknown>) => ({ ...createProfile('Ada Voss'), ...over })

  it('sends a spend as intent and adopts the ledger’s own numbers', async () => {
    useGavel.setState({ profile: ledger({ statPoints: 2 }), mode: 'solo' })
    fallback.calls = []
    fallback.answer = { ok: true, profile: ledger({ credits: 4112, statPoints: 1 }) }
    useGavel.getState().raiseStat('logic')
    expect(useGavel.getState().profile.stats.logic).toBe(4)
    await flush()

    expect(fallback.calls).toContain('progress:train')
    expect(useGavel.getState().profile.credits).toBe(4112)
    expect(JSON.parse(backing.get('gavel.profile.v2') || '{}').credits).toBe(4112)
  })

  it('rolls the guess back when the ledger refuses it', async () => {
    useGavel.setState({ profile: ledger({ statPoints: 2 }), mode: 'solo' })
    fallback.answer = { ok: false, message: 'No training points left to spend.', profile: ledger({ statPoints: 0 }) }
    useGavel.getState().raiseStat('logic')
    await flush()

    expect(useGavel.getState().profile.statPoints).toBe(0)
    expect(useGavel.getState().profile.stats.logic).toBe(3)
    expect(useGavel.getState().notice).toContain('No training points left')
  })

  it('pulls the account it will be seated from, without erasing a career that never synced', async () => {
    const career = ledger({ history: [{ motionId: 'm1', won: true, path: 'evidence', rounds: 3, reputation: 40, clout: 6, credits: 90, at: 'yesterday' }] })
    fallback.account = { profile: ledger({ credits: 240, history: [] }) }
    useGavel.setState({ profile: career })
    await remote.pullAccount()
    expect(useGavel.getState().profile.history).toHaveLength(1)
    expect(useGavel.getState().notice).toContain('not debated here yet')

    fallback.account = { profile: ledger({ credits: 9001, history: [{ motionId: 'm2', won: false, path: null, rounds: 2, reputation: -12, clout: 0, credits: 10, at: 'today' }] }) }
    await remote.pullAccount()
    expect(useGavel.getState().profile.credits).toBe(9001)
    expect(useGavel.getState().profile.history).toHaveLength(1)
  })
})
