import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { sourceIdentity } from './sourceIdentity'

/** Extend the existing technical map with the separate browser build input. */
export function phoneIdentity() {
 const identity = sourceIdentity()
 const inputs = { ...identity.inputs, 'phone.vite.config.ts': createHash('sha256').update(readFileSync('phone.vite.config.ts')).digest('hex') }
 identity.inputs = Object.fromEntries(Object.entries(inputs).sort(([a], [b]) => a.localeCompare(b)))
 identity.inputTreeSha256 = createHash('sha256').update(JSON.stringify(identity.inputs)).digest('hex')
 return identity
}
