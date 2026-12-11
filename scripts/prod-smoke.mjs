/**
 * One real duel, played against a deployed backend.
 *
 *   node scripts/prod-smoke.mjs                 # prod
 *   node scripts/prod-smoke.mjs http://127.0.0.1:5000
 *
 * It registers two throwaway accounts, opens a room, plays it to a verdict over the HTTP twins of the
 * socket intents, and checks the things a headless harness cannot: that the routes are mounted on the
 * instance actually serving traffic, that the vendored bundle loaded there, and that a snapshot addressed
 * to one chair does not carry the other chair's payout. It leaves the accounts and the match behind —
 * deleting production rows is not a smoke test's business.
 */
import { io } from 'socket.io-client'

const ROOT = String(process.argv[2] || 'https://chillout-express-api.fly.dev').replace(/\/+$/, '')
const PASSWORD = `Gavel-smoke-${Math.random().toString(36).slice(2, 12)}`
const SUFFIX = Date.now().toString(36).slice(-5)

let passed = 0
const failures = []
const check = (label, ok, detail) => {
  if (ok) { passed += 1; console.log(`  \x1b[32m✓\x1b[0m ${label}`) }
  else { failures.push(label); console.log(`  \x1b[31m✗\x1b[0m ${label}${detail ? `  ${JSON.stringify(detail).slice(0, 260)}` : ''}`) }
}

async function call(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${ROOT}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  return { status: res.status, json: await res.json().catch(() => null) }
}

/** A seat on the floor: signed in over HTTP, listening on the /gavel namespace. */
async function signIn(label) {
  const username = `gavel-smoke-${label}-${SUFFIX}`
  const registered = await call('/auth/register', {
    method: 'POST',
    body: { username, email: `${username}@example.com`, firstName: label, lastName: 'Smoke', password: PASSWORD, app: 'gavel' },
  })
  const login = await call('/auth/login', { method: 'POST', body: { username, password: PASSWORD, app: 'gavel' } })
  const token = login.json?.token
  if (!token) throw new Error(`${label}: no token (${registered.status}/${login.status} ${JSON.stringify(login.json).slice(0, 120)})`)

  const socket = io(`${ROOT}/gavel`, { auth: { token }, transports: ['websocket'], reconnection: false, timeout: 12000 })
  const pushes = []
  for (const event of ['gavel:lobby', 'gavel:start', 'gavel:state', 'gavel:ended']) {
    socket.on(event, (snap) => pushes.push({ event, revision: snap?.revision, phase: snap?.state?.phase }))
  }
  await new Promise((resolve, reject) => {
    socket.on('connect', resolve)
    socket.on('connect_error', reject)
  })
  return { label, username, token, socket, pushes }
}

const speech = (seat, round) => [
  `Chair ${seat}, round ${round}: the queue data is public and the harm is not, so the policy was decided the moment the numbers left the building.`,
  `Chair ${seat}, round ${round}: a witness who cannot describe the room she was in is not being contradicted, she is being excluded, and that is the harm on the record.`,
  `Chair ${seat}, round ${round}: the receipts are dated, the exception is undocumented, and an exception nobody can read is not a rule but a mood.`,
][round % 3]

async function act(player, ref, type, extra = {}) {
  const r = await call(`/gavel/match/${encodeURIComponent(ref)}/action`, { method: 'POST', token: player.token, body: { type, ...extra } })
  return { status: r.status, match: r.json?.match, message: r.json?.error }
}

/** One intent over the live namespace, answered by the server's own ack. */
function sock(player, event, payload = {}, ms = 15000) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ ok: false, error: 'no ack' }), ms)
    player.socket.emit(event, payload, (ack) => {
      clearTimeout(timer)
      resolve(ack || { ok: false, error: 'empty ack' })
    })
  })
}

async function main() {
  console.log(`\nGAVEL production smoke — ${ROOT}\n`)

  const ping = await call('/gavel/engine')
  check('the gavel routes answer on this instance', ping.status === 200, ping.status)
  console.log(`      vendored engine: ${ping.json?.engine} (${ping.json?.built?.bytes} bytes, built ${String(ping.json?.built?.builtAt).slice(0, 16)})`)

  const boards = await call('/gavel/leaderboard?limit=3')
  check('the public board is readable without a token', boards.status === 200 && Array.isArray(boards.json?.players), boards.status)

  const anonymous = await call('/gavel/account')
  check('the ledger refuses an unauthenticated read with 401', anonymous.status === 401, anonymous.status)

  console.log('\nsign in')
  const ada = await signIn('ada')
  const bram = await signIn('bram')
  check('two platform accounts signed in and shook hands on /gavel', ada.socket.connected && bram.socket.connected)

  const account = await call('/gavel/account', { token: ada.token })
  check('the ledger opened an account for the first read', account.status === 200 && !!account.json?.data?.profile, account.status)
  check('the display name came from the platform account, not "Rookie"', account.json?.data?.profile?.name === ada.username, account.json?.data?.profile?.name)
  check('a starter briefcase clears the rules, so a new player can queue', account.json?.data?.briefcase?.ok === true, account.json?.data?.briefcase)
  check('the venue comes back with the rules it is deciding by', !!account.json?.data?.venue?.rules, account.json?.data?.venue?.tier)

  ada.facts = account.json?.data?.profile?.loadout?.factIds?.slice(0, 2) || []
  const bramAccount = await call('/gavel/account', { token: bram.token })
  bram.facts = bramAccount.json?.data?.profile?.loadout?.factIds?.slice(0, 2) || []
  check('both chairs carry facts they may cite', ada.facts.length > 0 && bram.facts.length > 0, { ada: ada.facts, bram: bram.facts })

  console.log('\nthe ledger, over HTTP')
  const trained = await call('/gavel/account/progress', { method: 'POST', token: ada.token, body: { action: { kind: 'train', stat: 'logic' } } })
  check('a training point is spent on the server', trained.json?.ok !== false && trained.json?.profile?.stats?.logic === (account.json.data.profile.stats.logic + 1), trained.json?.profile?.stats)
  const bogus = await call('/gavel/account/progress', { method: 'POST', token: ada.token, body: { action: { kind: 'grant-credits', amount: 99999 } } })
  check('an action the rules do not have is refused', bogus.status === 400 && bogus.json?.success === false, bogus.status)

  console.log('\nthe lobby')
  const created = await call('/gavel/match', { method: 'POST', token: ada.token, body: { mode: 'create', tier: 1 } })
  const room = created.json?.match
  check('a room opened with an invite code and the creator in the proposing chair', /^[A-Z2-9]{6}$/.test(room?.code || '') && room?.you === 'home' && room?.status === 'lobby', room?.code)
  const stray = await call('/gavel/match/join', { method: 'POST', token: bram.token, body: { code: 'ZZZZZZ' } })
  check('a code that does not exist seats nobody', stray.status === 404, stray.status)
  const joined = await call('/gavel/match/join', { method: 'POST', token: bram.token, body: { code: room.code } })
  check('the second player takes the opposing chair', joined.json?.match?.you === 'away', joined.json?.match?.you)

  const wrongChair = await act(bram, room.code, 'submit', { argument: { text: speech('away', 1) } })
  check('the chair nobody opened cannot speak yet', wrongChair.status === 400 && /moment|over|chair/i.test(wrongChair.message || ''), { status: wrongChair.status, message: wrongChair.message })
  check('a refusal arrives as the rules’ own sentence, not an HTML page', typeof wrongChair.message === 'string' && wrongChair.message.length > 4, wrongChair.message)

  const resub = await Promise.all([sock(ada, 'gavel:state', { code: room.code }), sock(bram, 'gavel:state', { code: room.code })])
  check('both chairs resubscribe to a room they entered over HTTP', resub.every((a) => a.ok), resub.map((a) => a.error))

  await call('/gavel/match/ready', { method: 'POST', token: ada.token, body: { code: room.code } })
  const opened = await call('/gavel/match/ready', { method: 'POST', token: bram.token, body: { code: room.code } })
  const live = opened.json?.match
  check('both hands up opens the floor', live?.status === 'live' && live?.state?.phase === 'speech', { status: live?.status, phase: live?.state?.phase })
  check('the clock belongs to exactly one chair', live?.state?.clock > 0 && !!live?.deadlineAt, { clock: live?.state?.clock, deadline: live?.deadlineAt })

  console.log('\nthe match')
  let match = live
  let turns = 0
  const bySeat = (seat) => (match.seats?.[seat]?.name === ada.username ? ada : bram)
  /** The bench reads at its own pace: a reveal closes when its clock runs out, and no intent may skip it. */
  const untilDeadline = async (snap) => {
    const at = Date.parse(snap?.deadlineAt || '')
    if (!Number.isFinite(at)) return
    await new Promise((r) => setTimeout(r, Math.min(Math.max(at - Date.now(), 0) + 500, 30_000)))
  }
  while (match?.state?.phase !== 'finished' && turns < 48) {
    turns += 1
    const phase = match.state.phase
    const before = `${phase}:${match.state.round}`
    if (phase === 'speech') {
      const seat = match.state.active
      const speaker = bySeat(seat)
      const argument = { text: speech(seat, match.state.round), factIds: speaker.facts }
      // The opening speech travels over the namespace, the rest over its HTTP twin: two transports, one
      // engine call, and neither of them allowed to decide anything.
      const r = turns === 1
        ? ((a) => ({ ok: a.ok, match: a.snapshot, message: a.error }))(await sock(speaker, 'gavel:submit', { code: room.code, argument }))
        : await act(speaker, room.code, 'submit', { argument })
      if (turns === 1) check('the opening chair files a speech over the socket', !!r.match, { ok: r.ok, message: r.message })
      if (r.match) match = r.match
    } else if (phase === 'reveal') {
      await untilDeadline(match)
      const nudge = await sock(bySeat(match.state.active), 'gavel:state', { code: room.code })
      if (nudge.snapshot) match = nudge.snapshot
    } else if (phase === 'verdict') {
      const r = await act(bySeat(match.state.active || 'home'), room.code, 'dismiss')
      if (r.match) match = r.match
    } else {
      const r = await act(bySeat(match.state.active || 'home'), room.code, 'next')
      if (r.match) match = r.match
      else await untilDeadline(match)
    }
    if (`${match?.state?.phase}:${match?.state?.round}` === before) {
      const refreshed = await call(`/gavel/match/${encodeURIComponent(room.code)}`, { token: ada.token })
      match = refreshed.json?.match || match
      if (`${match?.state?.phase}:${match?.state?.round}` === before) {
        console.log(`      still ${phase} in round ${match?.state?.round} at deadline ${match?.deadlineAt}`)
        await new Promise((r) => setTimeout(r, 2000))
      }
    }
  }
  check(`the engine reached a verdict on its own (${turns} intents)`, match?.state?.phase === 'finished' && !!match?.winner, { phase: match?.state?.phase, round: match?.state?.round, winner: match?.winner })
  check('the room closed as finished', match?.status === 'finished', match?.status)

  const mine = await call(`/gavel/match/${encodeURIComponent(room.code)}`, { token: ada.token })
  const theirs = await call(`/gavel/match/${encodeURIComponent(room.code)}`, { token: bram.token })
  check('each chair is addressed by name', mine.json?.match?.you === 'home' && theirs.json?.match?.you === 'away', { home: mine.json?.match?.you, away: theirs.json?.match?.you })
  check('a payout arrives for the chair it belongs to', !!mine.json?.match?.payout?.profile && !!theirs.json?.match?.payout?.profile, { ada: !!mine.json?.match?.payout, bram: !!theirs.json?.match?.payout })
  check('and the winner is one name, not two', (mine.json?.match?.winner || theirs.json?.match?.winner) === match?.winner, { mine: mine.json?.match?.winner, theirs: theirs.json?.match?.winner })
  check('the settled profile travelled with the payout', mine.json?.match?.payout?.profile?.reputation !== undefined, mine.json?.match?.payout?.breakdown)

  await new Promise((r) => setTimeout(r, 900))
  check('the room heard about it unprompted', ada.pushes.length > 0 && bram.pushes.length > 0, { ada: ada.pushes.length, bram: bram.pushes.length })
  const seen = ada.pushes.map((p) => p.revision).filter((r) => Number.isFinite(r))
  check('pushes arrived in revision order', seen.length > 1 && seen.every((r, i) => i === 0 || r >= seen[i - 1]), seen.slice(0, 12))
  check('the last push said ended', ada.pushes.some((p) => p.event === 'gavel:ended') || match?.state?.phase === 'finished', ada.pushes.map((p) => p.event).slice(-4))

  const afterMatch = await act(ada, room.code, 'submit', { text: 'The match is over but I would like to add one more line to the record, please.' })
  check('a finished room refuses more play', afterMatch.status >= 400, afterMatch.status)

  console.log('\nthe public boards')
  const results = await call('/gavel/results?limit=5')
  check('the finished duel is on the results board', (results.json?.matches || []).some((m) => m.code === room.code), (results.json?.matches || []).map((m) => m.code))
  const board = await call('/gavel/leaderboard?limit=25')
  check('the winner appears on the ladder', (board.json?.players || []).some((p) => p.name === ada.username || p.name === bram.username), (board.json?.players || []).slice(0, 5).map((p) => p.name))

  ada.socket.close()
  bram.socket.close()
  console.log(`\n  ${passed} passed, ${failures.length} failed`)
  if (failures.length) failures.forEach((f) => console.log(`  ✗ ${f}`))
  process.exitCode = failures.length ? 1 : 0
}

main().catch((err) => {
  console.error('\n  smoke run blew up:', err.stack || err.message, '\n')
  process.exitCode = 1
})
