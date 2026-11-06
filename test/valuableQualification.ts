import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { sourceIdentity } from './support/sourceIdentity'
import { copyMutationWorkspace } from './support/mutationWorkspace'
import { runHeavyChild } from './support/heavyLease'
if (process.env.DIGINEXT_TEST_CONFIG !== '/home/shehanp12/Projects/test/diginext/.env.test.local') throw new Error('Select the approved absolute disposable config.')
const directory = resolve('output/testing/ticket21')
mkdirSync(directory, { recursive: true })
const fixtureDirectory = join(directory, 'fixtures')
mkdirSync(fixtureDirectory, { recursive: true })
const name = process.argv[2] ?? 'native'
const files = process.argv.slice(3)
const identity = sourceIdentity()
writeFileSync(join(directory, `${name}-input-map.json`), JSON.stringify(identity, null, 2))
const temporary = mkdtempSync(join(tmpdir(), 'diginext21-slice-'))
try {
  const workspace = join(temporary, 'source')
  copyMutationWorkspace(workspace, identity.inputs)
  const result = runHeavyChild({ cwd: workspace, directory, name, environment: { DIGINEXT_TEST_FIXTURE_DIRECTORY: fixtureDirectory }, args: ['-e', `const c=require('node:child_process');const r=c.spawnSync('xvfb-run',['-a',process.execPath,'--import','tsx','--test','--test-concurrency=1',...JSON.parse(process.argv[1])],{stdio:'inherit',env:{...process.env,DISPLAY:'',WAYLAND_DISPLAY:''}});process.exitCode=r.status??1`, JSON.stringify(files.length ? files : ['test/e2e/valuableKits.ts'])], timeout: 300_000 })
  console.log(JSON.stringify({ name, status: result.lease.status, queueWaitMs: result.lease.queueWaitMs, cleanupVerified: result.lease.cleanupVerified, identity: identity.inputTreeSha256, log: result.log }))
  process.exitCode = result.lease.status
} finally { rmSync(temporary, { recursive: true, force: true }) }
