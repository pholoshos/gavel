import fs from 'node:fs'

const m = JSON.parse(fs.readFileSync('public/assets/manifest.json', 'utf8'))
const arena = fs.readFileSync('src/three/Arena.tsx', 'utf8')
const actors = fs.readFileSync('src/three/Actors.tsx', 'utf8')
const procedural = new Set(['venue-floor', 'venue-wall', 'gavel'])

const patterns = [/role:\s*'([^']+)'/g, /role="([^"]+)"/g]
const used = new Set()
for (const src of [arena, actors]) {
  for (const re of patterns) {
    for (const match of src.matchAll(re)) used.add(match[1])
  }
}

const byId = new Map(m.props.map((p) => [p.id, p]))
const roleMap = m.roles || {}
const unresolved = []
const missingFile = []

for (const role of used) {
  const mapped = roleMap[role]
  const targetId = typeof mapped === 'string' ? mapped : mapped?.id
  const hit = byId.get(targetId) || byId.get(role)
  if (!hit) {
    if (!procedural.has(role)) unresolved.push(role)
    continue
  }
  const exists = fs.existsSync(`public/assets/${hit.file}`)
  if (!exists) missingFile.push(`${role} -> ${hit.file}`)
  console.log(
    role.padEnd(22),
    hit.id.padEnd(20),
    exists ? 'ok' : 'MISSING FILE',
    String(hit.scaleHint).padEnd(4),
    hit.sizeUnits || '',
  )
}

console.log('--- used roles:', used.size)
console.log('--- unresolved:', JSON.stringify(unresolved))
console.log('--- missing files:', JSON.stringify(missingFile))
console.log('--- declared unavailable:', JSON.stringify(m.unavailable))
console.log('--- scale:', JSON.stringify(m.scale))
