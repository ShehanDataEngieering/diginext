import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { runHeavyChild } from '../support/heavyLease'
import { classifyMutation } from '../support/mutationResult'

// Tooling execution seam: the parent stays unlocked; each actual child leases itself.
for (const mode of ['timeout', 'signal'] as const) test(`leased ${mode} is classified from actual child termination before assertion text`, () => {
  const directory=mkdtempSync(join(resolve('output/testing/ticket22'),'classification-control-'))
  {
    const child=runHeavyChild({cwd:process.cwd(),directory,name:mode,args:['-e',mode==='timeout' ? 'setInterval(()=>{},1000)' : "process.stderr.write('AssertionError [ERR_ASSERTION]: controlled public criterion\\n');process.kill(process.pid,'SIGTERM')"],timeout:mode==='timeout'?150:10000})
    const lease=JSON.parse(readFileSync(child.evidencePath,'utf8'))
    assert.equal(mode==='timeout'?lease.error:lease.signal,mode==='timeout'?'ETIMEDOUT':'SIGTERM','control must reach actual child termination')
    const outcome=Reflect.apply(classifyMutation,undefined,[child.result,'controlled public criterion',lease])
    assert.equal(outcome,mode==='timeout'?'timed-out':'invalid','child termination must override any printed behavioral assertion')
  }
})
