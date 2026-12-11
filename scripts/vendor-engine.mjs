#!/usr/bin/env node
/**
 * Copies the built rules engine into the authoritative backend so the server decides outcomes with the
 * game's own code instead of a second implementation that can drift from it.
 *
 *   npm run engine:vendor            ->  <backend>/vendor/gavel-engine.mjs
 *
 * The destination defaults to the sibling Express app and can be overridden with --target=/path. Only
 * the single .mjs moves: it has no imports left in it, which is what makes vendoring it safe.
 */
import { copyFile, readFile, writeFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const args = process.argv.slice(2)
const flag = (name, fallback) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback

const source = join(ROOT, 'dist-engine', 'gavel-engine.mjs')
if (!existsSync(source)) {
  console.error('\nNothing to vendor. Run `npm run engine:bundle` first.\n')
  process.exit(1)
}

const targetDir = resolve(flag('target', join(ROOT, '..', 'chillout-express-api', 'vendor')))
const target = join(targetDir, 'gavel-engine.mjs')
const built = await readFile(source, 'utf8')
const version = built.match(/ENGINE_VERSION = ["']([^"']+)["']/)?.[1] ?? 'unknown'
const previous = existsSync(target) ? await readFile(target, 'utf8') : ''
const stamped = existsSync(join(targetDir, 'gavel-engine.build.json'))

if (previous === built && stamped) {
  console.log(`\n  ${target.replace(process.cwd(), '.')} is already current (${version})\n`)
  process.exit(0)
}

await mkdir(targetDir, { recursive: true })
const metadata = `${JSON.stringify({
  version,
  bytes: built.length,
  builtAt: new Date().toISOString(),
  from: 'gavel/src/server/engine.ts',
  command: 'npm run engine:bundle && npm run engine:vendor',
}, null, 2)}\n`
await copyFile(source, target)
const kb = (built.length / 1024).toFixed(1)
await writeFile(join(targetDir, 'gavel-engine.build.json'), metadata)
console.log(`\n  vendored ${version} (${kb} kB) -> ${target}\n  restart the backend to load it\n`)
