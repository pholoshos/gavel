#!/usr/bin/env node
/**
 * Renders the authored voice library to MP3.
 *
 *   ELEVENLABS_API_KEY=... npm run voice -- --voice=bench --section=bench,result,promotion
 *   npm run voice -- --list-voices          # the ids your account actually exposes
 *   npm run voice -- --dry-run              # what would be rendered, and how many characters
 *
 * The key is read here, in Node, and never enters the bundle: nothing in src/ imports this file and
 * nothing here is reachable from the browser. Output lands in public/assets/voice/<voice>/<clip-id>.mp3
 * plus index.json, which is the only thing the game reads — a clip missing from that index is spoken by
 * the browser's own synthesiser instead, so an unfinished render is a playable game, not a broken one.
 *
 * Re-running is cheap: files already on disk are skipped unless --force, and the index is rebuilt from
 * whatever is present, so you can render the bench today and the cast next month.
 */
import { mkdir, writeFile, readFile, access } from 'node:fs/promises'
import { existsSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const API = 'https://api.elevenlabs.io/v1'
/**
 * Credits charged per 1,000 characters, measured against this account rather than read off a pricing
 * page: a 337-character render cost 135 credits on multilingual and 185 cost 37 on flash. ElevenLabs
 * reports the allowance in credits, not characters, so a render plan that mixes the two up will either
 * stop four fifths early or run into a quota refusal mid-sentence. Unknown models take the dearer rate.
 */
const CREDITS_PER_1000 = {
  eleven_multilingual_v2: 400,
  eleven_v2: 400,
  eleven_turbo_v2: 200,
  eleven_turbo_v2_5: 200,
  eleven_flash_v2: 200,
  eleven_flash_v2_5: 200,
}
/** ElevenLabs counts characters loosely, so the queue stops short of the exact allowance. */
const QUOTA_MARGIN = 300

const args = parseArgs(process.argv.slice(2))
const rate = CREDITS_PER_1000[args.model] ?? 400

if (args.help) {
  console.log(USAGE)
  process.exit(0)
}

const env = await readEnv(join(ROOT, '.env'))
const apiKey = process.env.ELEVENLABS_API_KEY || env.ELEVENLABS_API_KEY || ''

const { voiceScript, clipId, VOICE_DIR } = await loadScriptModule()
const { CAST } = await loadCastModule()

const script = voiceScript()
const outRoot = join(ROOT, 'public', VOICE_DIR)

if (args.listVoices) {
  await listVoices(apiKey)
  process.exit(0)
}

if (!apiKey && !args.dryRun) {
  console.error('\nNo ELEVENLABS_API_KEY found in the environment or in .env.')
  console.error('Set it for this command only, or put it in .env (which .gitignore already excludes).\n')
  console.error('Nothing needs re-rendering to play: absent clips fall back to browser synthesis.\n')
  process.exit(1)
}

const wantVoices = csv(args.voice)
const wantSections = csv(args.section)
const ids = CAST.reduce((map, entry) => map.set(entry.id, entry.elevenId ?? process.env[`ELEVEN_VOICE_${String(entry.id).toUpperCase()}`] ?? null), new Map())

const jobs = []
for (const [voiceId, lines] of Object.entries(script)) {
  if (wantVoices.length && !wantVoices.includes(voiceId)) continue
  for (const line of lines) {
    if (wantSections.length && !wantSections.some((s) => line.section === s || line.key.startsWith(`${s}.`))) continue
    jobs.push({ voiceId, section: line.section, key: line.key, text: line.text, id: clipId(line.text) })
  }
}

/**
 * One speaker rendered across two models sounds like two people inside the same match, which is the whole
 * thing the clip-keying scheme exists to prevent. So the model behind each voice is remembered in
 * index.json, and a voice already recorded on another model is left alone unless --allow-model-drift
 * says otherwise. Voices rendered before provenance was kept report null and are only warned about:
 * guessing at a model is how a drift gets baked in silently.
 */
const declaredModels = await readFile(join(outRoot, 'index.json'), 'utf8')
  .then((raw) => JSON.parse(raw).models ?? {})
  .catch(() => ({}))

const drifting = [...new Set(jobs.map((j) => j.voiceId))].filter((v) => declaredModels[v] && declaredModels[v] !== args.model)
const driftNotice = drifting.length && !args.allowModelDrift
  ? `  drift     skipping ${drifting.map((v) => `${v} (on ${declaredModels[v]})`).join(', ')} — render them on the same model, or pass --allow-model-drift`
  : null
if (driftNotice) {
  for (let i = jobs.length - 1; i >= 0; i -= 1) if (drifting.includes(jobs[i].voiceId)) jobs.splice(i, 1)
}

const totalChars = jobs.reduce((n, j) => n + j.text.length, 0)
console.log(`\nGAVEL voice renderer`)
console.log(`  script      ${Object.keys(script).length} voices, ${jobs.length} authored clips, ${totalChars.toLocaleString()} characters`)
console.log(`  output      ${outRoot.replace(process.cwd(), '.')}`)
console.log(`  model       ${args.model}`)
if (wantVoices.length) console.log(`  voices      ${wantVoices.join(', ')}`)
if (wantSections.length) console.log(`  sections    ${wantSections.join(', ')}`)
if (driftNotice) console.log(`\n${driftNotice}`)

if (!args.dryRun) await capToQuota()

if (args.dryRun) {
  const byVoice = new Map()
  for (const job of jobs) {
    const entry = byVoice.get(job.voiceId) ?? { clips: 0, chars: 0, fresh: 0 }
    entry.clips += 1
    entry.chars += job.text.length
    if (!existsSync(join(outRoot, job.voiceId, `${job.id}.mp3`))) entry.fresh += job.text.length
    byVoice.set(job.voiceId, entry)
  }
  for (const [voiceId, entry] of byVoice) {
    const missing = entry.clips && !ids.get(voiceId) ? '  <- no voice id, set it in src/game/content/voices.ts' : ''
    const credits = Math.ceil((entry.fresh / 1000) * rate)
    console.log(`  ${voiceId.padEnd(8)} ${String(entry.clips).padStart(4)} clips ${String(entry.chars).padStart(6)} chars ~${credits.toLocaleString()} credits${missing}`)
  }
  console.log('\nDry run: nothing was requested and no files were written.\n')
  process.exit(0)
}

mkdirSync(outRoot, { recursive: true })
let rendered = 0
let skipped = 0
let failed = 0
let blocked = 0
let quotaStopped = false
const voicedByThisRun = new Set()

const queue = [...jobs]
const workers = Array.from({ length: Math.max(1, Number(args.concurrency) || 3) }, () => worker())
await Promise.all(workers)

/** Rebuild the index from the files that exist, so partial renders stay honest. */
const index = { generatedAt: new Date().toISOString(), model: args.model, voices: {}, models: {} }
for (const voiceId of Object.keys(script)) {
  const dir = join(outRoot, voiceId)
  if (!existsSync(dir)) continue
  const { readdir } = await import('node:fs/promises')
  const files = (await readdir(dir)).filter((f) => f.endsWith('.mp3')).map((f) => f.replace(/\.mp3$/, ''))
  if (!files.length) continue
  index.voices[voiceId] = files.sort()
  index.models[voiceId] = voicedByThisRun.has(voiceId) ? args.model : declaredModels[voiceId] ?? null
}
await writeFile(join(outRoot, 'index.json'), `${JSON.stringify(index, null, 2)}\n`)
const ready = Object.values(index.voices).reduce((n, list) => n + list.length, 0)
console.log(`\n  rendered ${rendered}, already present ${skipped}, failed ${failed}, unvoiced ${blocked}`)
console.log(`  index.json now lists ${ready} playable clips across ${Object.keys(index.voices).length} voices\n`)

async function worker() {
  while (queue.length && !quotaStopped) {
    const job = queue.shift()
    const voiceId = ids.get(job.voiceId)
    if (!voiceId) {
      if (job.voiceId !== 'bench' || blocked === 0) {
        console.log(`  ! ${job.voiceId}: no ElevenLabs voice id — see --list-voices, then set elevenId in src/game/content/voices.ts`)
      }
      blocked += 1
      continue
    }
    const file = join(outRoot, job.voiceId, `${job.id}.mp3`)
    if (!args.force && await exists(file)) {
      skipped += 1
      continue
    }
    try {
      const audio = await synthesize(apiKey, voiceId, job.text, args.model)
      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, audio)
      rendered += 1
      voicedByThisRun.add(job.voiceId)
      if (rendered % 10 === 0) console.log(`  … ${rendered} rendered`)
    } catch (error) {
      failed += 1
      // A quota refusal is not transient: keep going and every remaining clip fails the same way.
      if (/quota|billing|limit|payment/i.test(error.message)) {
        quotaStopped = true
        console.log(`  x account refused: ${error.message}`)
        console.log(`  ! ${queue.length} clips left unrendered. Re-run the same command when the allowance refills — finished clips are skipped, not re-billed.`)
        break
      }
      console.log(`  x ${job.voiceId}/${job.key}: ${error.message}`)
      if (/429|rate/i.test(error.message)) await sleep(4000)
    }
    await sleep(Number(args.gap ?? 120))
  }
}

/**
 * A monthly-quota account cannot pay for the whole library at once, and a queue that outruns it would
 * spend twenty minutes failing on requests that could never have succeeded. The allowance is spent one
 * complete speaker at a time, and clips already on disk are free, so the same command resumes where this
 * one stopped once the quota refills.
 */
async function capToQuota() {
  const remaining = await fetchRemaining()
  if (remaining === null) return
  const budget = remaining - QUOTA_MARGIN
  const cost = (chars) => Math.ceil((chars / 1000) * rate)
  const voices = new Map()
  for (const job of jobs) {
    const entry = voices.get(job.voiceId) ?? { jobs: [], fresh: 0 }
    entry.jobs.push(job)
    if (args.force || !existsSync(join(outRoot, job.voiceId, `${job.id}.mp3`))) entry.fresh += job.text.length
    voices.set(job.voiceId, entry)
  }

  const keep = []
  const deferred = []
  let spent = 0
  let closed = false
  for (const [voiceId, entry] of voices) {
    // The queue runs in cast priority order, so the first speaker the allowance cannot finish closes the
    // run: a rival rendered three sentences deep would sound like two people inside the same match.
    if (closed || spent + cost(entry.fresh) > budget) {
      closed = true
      deferred.push(voiceId)
      continue
    }
    spent += cost(entry.fresh)
    keep.push(...entry.jobs)
  }

  jobs.length = 0
  jobs.push(...keep)
  console.log(`  quota       ${remaining.toLocaleString()} credits left at ${rate}/1k chars · ${spent.toLocaleString()} queued${deferred.length ? ` · deferred: ${deferred.join(', ')}` : ''}`)
}

/** Null means unknown, and an unknown allowance must not stop a render the account could afford. */
async function fetchRemaining() {
  if (args.noQuotaCheck) return null
  try {
    const res = await fetch(`${API}/user`, { headers: { 'xi-api-key': apiKey } })
    if (!res.ok) return null
    const sub = (await res.json()).subscription ?? {}
    if (!Number.isFinite(sub.character_limit) || sub.character_limit === -1) return null
    return Math.max(0, sub.character_limit - (sub.character_count ?? 0))
  } catch {
    return null
  }
}

async function synthesize(key, voiceId, text, model) {
  const res = await fetch(`${API}/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
    body: JSON.stringify({
      text,
      model_id: model,
      // Slight stability keeps a chair sounding like the same chair across 300 renders.
      voice_settings: { stability: 0.42, similarity_boost: 0.75, style: 0.18, use_speaker_boost: true },
    }),
  })
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(`HTTP ${res.status} ${detail.slice(0, 180)}`)
  }
  return Buffer.from(await res.arrayBuffer())
}

async function listVoices(key) {
  if (!key) {
    console.error('\n--list-voices needs ELEVENLABS_API_KEY.\n')
    return
  }
  const res = await fetch(`${API}/voices`, { headers: { 'xi-api-key': key } })
  if (!res.ok) {
    console.error(`Voice list failed: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`)
    return
  }
  const data = await res.json()
  console.log('\nYour ElevenLabs voices — put the one you want in src/game/content/voices.ts as elevenId,\n')
  for (const v of data.voices ?? []) {
    console.log(`  ${v.voice_id}  ${v.name}${v.category ? `  (${v.category})` : ''}`)
  }
  console.log('')
}

/** The game's own module graph, resolved by Vite so TypeScript and extensionless imports work. */
async function loadScriptModule() {
  const server = await createServer({ root: ROOT, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' })
  try {
    return await server.ssrLoadModule('/src/game/content/script.ts')
  } finally {
    await server.close()
  }
}

async function loadCastModule() {
  const server = await createServer({ root: ROOT, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' })
  try {
    return await server.ssrLoadModule('/src/game/content/voices.ts')
  } finally {
    await server.close()
  }
}

async function exists(path) {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

async function readEnv(path) {
  if (!existsSync(path)) return {}
  const raw = await readFile(path, 'utf8')
  const out = {}
  for (const line of raw.split('\n')) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/)
    if (!match || line.trim().startsWith('#')) continue
    out[match[1]] = match[2].trim().replace(/^["']|["']$/g, '')
  }
  return out
}

function parseArgs(list) {
  const out = {}
  for (const item of list) {
    if (item === '--dry-run') out.dryRun = true
    else if (item === '--force') out.force = true
    else if (item === '--list-voices') out.listVoices = true
    else if (item === '--no-quota-check') out.noQuotaCheck = true
    else if (item === '--allow-model-drift') out.allowModelDrift = true
    else if (item === '--help' || item === '-h') out.help = true
    else {
      const match = item.match(/^--([^=]+)(?:=(.*))?$/)
      if (match) out[match[1]] = match[2] === undefined ? true : match[2]
    }
  }
  out.model = out.model || 'eleven_multilingual_v2'
  return out
}

function csv(value) {
  if (!value || value === true) return []
  return String(value).split(',').map((s) => s.trim()).filter(Boolean)
}

/** A declaration, not a const: top-level await means the workers run before this line would execute. */
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

const USAGE = `
npm run voice -- [flags]

  --voice=a,b          only these speakers (bench, player, dani, marco, bea, hollis, ima, rashid, yuki, eoin, sol, nadia)
  --section=a,b        only these parts of the script (bench, result, promotion, chair, intro, claim, premise,
                       flourish, opener, rebuttal, fallacy, closing, objection, riposte, quip, spotlight, sustain, overrule)
  --model=name         ElevenLabs model, default eleven_multilingual_v2
  --concurrency=n      parallel requests, default 3
  --gap=ms             pause between requests, default 120
  --dry-run            print the queue and exit
  --force              re-render clips that already exist
  --list-voices        show the voice ids on your account
  --no-quota-check     queue everything even if the account allowance cannot cover it
  --allow-model-drift  render a speaker that already has clips from a different model

Quota is read from /v1/user before anything is requested and the queue is trimmed to what is left, so a
partial render is a deliberate tranche rather than a run that died mid-sentence. Re-run the same command
when the allowance refills: clips on disk are skipped and never re-billed.

index.json remembers which model produced each speaker and refuses to mix two inside one voice. Keep a
new rival on the model the cast already uses, which --voice=names in the drift line if you guess wrong.
`
