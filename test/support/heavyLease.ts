import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const lock = '/home/shehanp12/Projects/test/diginext/output/testing/coordination/live-heavy.lock'

/** Queue time is unbounded by the execution timeout; each child owns one lease through cleanup. */
export function runHeavyChild(options: { cwd: string; directory: string; name: string; args: string[]; timeout: number; environment?: NodeJS.ProcessEnv }) {
  const queuedAt = Date.now()
  const evidencePath = join(options.directory, `${options.name}-lease.json`)
  const wrapper = `
    const fs=require('node:fs'),cp=require('node:child_process');
    const spec=JSON.parse(process.argv[1]),acquiredAt=Date.now();
    const fixtureDir=spec.environment?.DIGINEXT_TEST_FIXTURE_DIRECTORY??process.env.DIGINEXT_TEST_FIXTURE_DIRECTORY;
    const remaining=()=>fixtureDir&&fs.existsSync(fixtureDir)?fs.readdirSync(fixtureDir).filter(n=>n.endsWith('.json')).sort():[];
    const before=remaining();
    const result=cp.spawnSync(process.execPath,spec.args,{cwd:spec.cwd,env:{...process.env,...spec.environment},encoding:'utf8',timeout:spec.timeout,maxBuffer:8*1024*1024});
    fs.writeFileSync(spec.evidencePath,JSON.stringify({queuedAt:spec.queuedAt,acquiredAt,finishedAt:Date.now(),queueWaitMs:acquiredAt-spec.queuedAt,fixtureManifestsBefore:before,fixtureManifestsAfter:remaining(),cleanupVerified:JSON.stringify(before)===JSON.stringify(remaining()),status:result.status,signal:result.signal,error:result.error?.code??null,args:spec.args,cwd:spec.cwd},null,2));
    process.stdout.write(result.stdout??'');process.stderr.write(result.stderr??'');
    process.exitCode=result.error?.code==='ETIMEDOUT'?124:result.status??1;
  `
  const result = spawnSync('flock', ['-x', lock, process.execPath, '-e', wrapper, JSON.stringify({ ...options, evidencePath, queuedAt })], {
    cwd: options.cwd, env: process.env, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024
  })
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`
  const log = join(options.directory, `${options.name}.log`)
  writeFileSync(log, output, { mode: 0o600 })
  const lease = JSON.parse(readFileSync(evidencePath, 'utf8')) as { status: number; error: string | null; queueWaitMs: number; cleanupVerified: boolean }
  if (!lease.cleanupVerified) throw new Error('Owned fixture cleanup did not restore the manifest baseline; inspect recovery records.')
  return { result, output, log, evidencePath, lease }
}
