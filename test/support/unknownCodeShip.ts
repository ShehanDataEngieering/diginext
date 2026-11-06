import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { phoneIdentity } from './phoneIdentity'

const directory = process.env.DIGINEXT_UNKNOWN_REPORT_DIRECTORY
assert.ok(directory && isAbsolute(directory))
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const hash = (b: string | Buffer) => createHash('sha256').update(b).digest('hex')
assert.equal(git('branch', '--show-current'), 'feat/ticket-28-confirmed-unknown-code-outcome')
assert.equal(git('merge-base', 'HEAD', 'fb98dcfddc0356a5ca78aca70965cb4a4e5b7b0b'), 'fb98dcfddc0356a5ca78aca70965cb4a4e5b7b0b')
const identity = phoneIdentity()
const frozen = JSON.parse(readFileSync(join(directory, 'input-map.json'), 'utf8'))
assert.deepEqual(identity.inputs, frozen.inputs, 'checked working technical bytes')
for (const [path, digest] of Object.entries(identity.inputs)) assert.equal(hash(execFileSync('git', ['show', `:${path}`])), digest, `checked index bytes: ${path}`)
const baseline = JSON.parse(readFileSync(join(directory, 'baseline.json'), 'utf8'))
const mutations = JSON.parse(readFileSync(join(directory, 'mutations.json'), 'utf8'))
assert.equal(baseline.complete, true); assert.equal(mutations.complete, true)
assert.equal(baseline.identity, identity.inputTreeSha256); assert.equal(mutations.identity, identity.inputTreeSha256)
assert.deepEqual(baseline.groups.map((g: any) => [g.name, g.status, g.count]), [['types', 0, 0], ['bundles', 0, 0], ['offline', 0, 0], ['unknown-browser', 0, 7], ['known-browser', 0, 8], ['known-http', 0, 4]])
assert.equal(mutations.mutations.length, 12)
for (const entry of [...baseline.groups, ...mutations.mutations]) {
  const name = entry.name ?? entry.id
  assert.equal(hash(readFileSync(join(directory, `${name}.log`))), entry.logSha256, `checked log: ${name}`)
  const lease = JSON.parse(readFileSync(join(directory, `${name}-lease.json`), 'utf8'))
  assert.deepEqual(lease, entry.lease)
  assert.equal(lease.cleanupVerified, true); assert.equal(lease.signal, null); assert.equal(lease.error, null)
  assert.deepEqual(lease.fixtureManifestsBefore, []); assert.deepEqual(lease.fixtureManifestsAfter, [])
  if (entry.id) { assert.equal(entry.executed, true); assert.equal(entry.outcome, 'killed'); assert.equal(lease.status, 1) }
  else assert.equal(lease.status, 0)
}
assert.equal(git('diff', 'fb98dcfddc0356a5ca78aca70965cb4a4e5b7b0b', '--', 'src/main/db/migrations', 'src/main/db/schema.ts'), '', 'released schema bytes preserved')
execFileSync('git', ['diff', '--cached', '--check'])
console.log(`SAFE SHIP_CHECK: exact working/index ${identity.inputTreeSha256}; types, temporary bundles, parser/sample/environment, 7 new + 12 regression cases and 12 intended kills; all owned manifests empty.`)
