import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { sourceIdentity } from '../support/sourceIdentity'
import { copyMutationWorkspace } from '../support/mutationWorkspace'
import { runHeavyChild } from '../support/heavyLease'
import { classifyMutation } from '../support/mutationResult'

type Mutant = { id: string; file: string; before: string; after: string; test: string; pattern: string; assertion: string }
const review = 'test/integration/kitReview.ts', restoration = 'test/integration/kitRestoration.ts', concurrency = 'test/integration/kitReviewConcurrency.ts', exports = 'test/integration/kitReviewExport.ts'
const releaseSource = 'src/service/kitReviewOperations.ts', correctionSource = 'src/service/kitCorrectionOperations.ts'
const plans: Mutant[] = [
  { id: 'current-reviewer-required', file: releaseSource, before: 'await requireKitReviewer(tx, verified, authority)', after: '// regression: reviewer check removed', test: review, pattern: '^release denies', assertion: 'ordinary staff cannot forge release authority' },
  { id: 'hold-movement-revision', file: releaseSource, before: 'state.history.revision !== input.expectedRevision', after: 'false', test: review, pattern: '^release denies', assertion: 'stale movement revision cannot release a hold' },
  { id: 'exact-hold-identity', file: releaseSource, before: 'state.holds.find((h) => h.id === input.holdId)', after: 'state.holds[0]', test: review, pattern: '^release denies', assertion: 'review must target the exact current hold' },
  { id: 'release-reason', file: releaseSource, before: '!raw.reason.trim()', after: 'false', test: review, pattern: '^release denies', assertion: 'as-is release requires recorded reason and condition' },
  { id: 'release-condition', file: releaseSource, before: '!raw.condition.trim()', after: 'false', test: review, pattern: '^release denies', assertion: 'as-is release requires recorded reason and condition' },
  { id: 'release-reviews-corrections', file: releaseSource, before: 'state.corrections.filter((c) => c.checkRequestId === hold.requestId).length !== input.expectedCorrectionVersion', after: 'false', test: review, pattern: '^ordinary verified staff', assertion: 'new correction requires explicit fresh review before release' },
  { id: 'restored-complete-evidence', file: releaseSource, before: '!facts.complete || facts.problems.length', after: 'false', test: restoration, pattern: '^restored completeness', assertion: 'incomplete or damaged restored evidence cannot release the hold' },
  { id: 'restored-original-components', file: 'src/shared/kitReview.ts', before: 'return [...new Set([...(captured?.components ?? []), ...check.checklist.components, ...submitted, ...state.checklist.components])]', after: 'return [...state.checklist.components]', test: restoration, pattern: '^restored completeness', assertion: 'removing an original missing component from the current list cannot claim restored completeness' },
  { id: 'staff-correction-allowed', file: correctionSource, before: 'await requireCurrentKitActor(tx, verified)', after: "throw new RequestError('Reviewer only regression', 403)", test: review, pattern: '^ordinary verified staff', assertion: 'public POST /v1/valuable-units/1/corrections must succeed, received 403' },
  { id: 'correction-reason', file: correctionSource, before: '!raw.reason.trim()', after: 'false', test: review, pattern: '^ordinary verified staff', assertion: 'reasonless correction must be refused' },
  { id: 'trusted-correction-actor', file: correctionSource, before: 'entryActor: actor,', after: "entryActor: (raw as unknown as {entryActor:string}).entryActor,", test: review, pattern: '^ordinary verified staff', assertion: 'correction actor cannot be supplied by the caller' },
  { id: 'correction-version-conflict', file: correctionSource, before: 'versions.length !== input.expectedVersion', after: 'false', test: review, pattern: '^ordinary verified staff', assertion: 'stale correction version cannot overwrite another append' },
  { id: 'original-checks-visible', file: 'src/service/valuableOperations.ts', before: 'checks: row.checks as KitCheck[]', after: 'checks: (row.kit_corrections as unknown[]).length ? [] : row.checks as KitCheck[]', test: review, pattern: '^ordinary verified staff', assertion: 'original missing battery answer remains independently visible after correction' },
  { id: 'correction-original-ownership', file: 'src/main/db/repositories/photoObjects.ts', before: 'UNION ALL SELECT 1 FROM kit_correction_photos WHERE reference = ?', after: 'UNION ALL SELECT 1 FROM kit_correction_photos WHERE reference = ? AND false', test: exports, pattern: '^historical handover export', assertion: 'historical original and appended photo ownership must survive gallery cleanup and retirement' },
  { id: 'correction-history-export', file: 'src/service/kitReviewExport.ts', before: 'if (!events.length) return', after: 'return', test: exports, pattern: '^historical handover export', assertion: 'reopened historical export must include separately appended check corrections' },
  { id: 'restored-photo-ownership', file: 'src/main/db/repositories/photoObjects.ts', before: 'UNION ALL SELECT 1 FROM kit_release_photos WHERE reference = ?', after: 'UNION ALL SELECT 1 FROM kit_release_photos WHERE reference = ? AND false', test: restoration, pattern: '^restored completeness', assertion: 'restored review evidence owns its new original photo indefinitely' },
  { id: 'trusted-release-actor', file: releaseSource, before: 'entryActor: actor,', after: "entryActor: (raw as unknown as {entryActor:string}).entryActor,", test: review, pattern: '^release denies', assertion: 'release actor is authenticated independently from submitted fields' },
  { id: 'trusted-release-entry-time', file: releaseSource, before: 'new Date(String(clock!.entered)).toISOString()', after: "(raw as unknown as {entryTime:string}).entryTime", test: review, pattern: '^release denies', assertion: 'release Entry Time comes from the database' },
  { id: 'trusted-correction-entry-time', file: correctionSource, before: 'new Date(String(clock!.entered)).toISOString()', after: "(raw as unknown as {entryTime:string}).entryTime", test: review, pattern: '^ordinary verified staff', assertion: 'correction Entry Time cannot be forged' },
  { id: 'native-valuableRelease-session', file: 'src/main/ipc/dataHandlers.ts', before: 'const accessToken = await sessions.requireSession(event)', after: "const accessToken = await sessions.requireSession(event).catch((error: unknown) => { if (channel === IPC_CHANNELS.valuableRelease) return 'invalid'; throw error })", test: 'test/e2e/kitReview.ts', pattern: '^reviewer explicitly', assertion: 'every new review IPC operation requires the bound live main session' },
  { id: 'native-valuableCorrect-session', file: 'src/main/ipc/dataHandlers.ts', before: 'const accessToken = await sessions.requireSession(event)', after: "const accessToken = await sessions.requireSession(event).catch((error: unknown) => { if (channel === IPC_CHANNELS.valuableCorrect) return 'invalid'; throw error })", test: 'test/e2e/kitReview.ts', pattern: '^reviewer explicitly', assertion: 'every new review IPC operation requires the bound live main session' },
  { id: 'captured-expected-parts-before-return', file: 'src/shared/kitReview.ts', before: '...(captured?.components ?? [])', after: '...[]', test: 'test/integration/kitStaleReview.ts', pattern: '^restored release includes', assertion: 'restored review must include expected parts from the immutable captured checklist before the stale return' },
  { id: 'captured-facts-native-visible', file: 'src/renderer/src/components/KitCapturedFacts.tsx', before: 'if (!input) return null', after: 'return null', test: 'test/e2e/kitReview.ts', pattern: '^native held review', assertion: 'native reviewer must see the original captured checklist version' },
  { id: 'release-never-clears-new-hold', file: 'src/service/valuableOperations.ts', before: 'r.hold_id = kh.id', after: 'r.unit_id = kh.unit_id', test: concurrency, pattern: '^release of one specific hold', assertion: 'later physical return creates its own new current hold' }
]
const hash = (file: string): string => createHash('sha256').update(readFileSync(file)).digest('hex')
const directory = process.env.DIGINEXT_KIT_REVIEW_REPORT_DIRECTORY
assert.ok(directory && isAbsolute(directory), 'Select a new absolute owned Ticket22 report directory.')
assert.equal(process.env.DIGINEXT_TEST_CONFIG, '/home/shehanp12/Projects/test/diginext/.env.test.local', 'Select only the approved test config.')
mkdirSync(directory, { recursive: true })
const identity = sourceIdentity()
const phase = process.env.DIGINEXT_KIT_REVIEW_PHASE ?? 'baseline'
assert.ok(['baseline','mutate'].includes(phase))
const baselinePath = join(directory, 'baseline.json')
const write = (path: string, data: unknown): void => writeFileSync(path, JSON.stringify(data,null,2), {flag:'wx',mode:0o600})
const execute = (cwd: string, name: string, files: string[], pattern?: string) => {
  const fixtures = join(directory, name+'-fixtures'); mkdirSync(fixtures)
  const args = ['--import','tsx','--test','--test-concurrency=1',...(pattern ? ['--test-name-pattern='+pattern] : []),...files]
  const native = files.some((f) => f.startsWith('test/e2e/'))
  const child = runHeavyChild({cwd,directory,name,args: native ? ['-e', "const r=require('node:child_process').spawnSync('xvfb-run',['-a',process.execPath,...process.argv.slice(1)],{stdio:'inherit'});if(r.signal)process.kill(process.pid,r.signal);else process.exit(r.status??1)",'--',...args] : args,timeout:600000,environment:{DIGINEXT_TEST_CONFIG:process.env.DIGINEXT_TEST_CONFIG,DIGINEXT_TEST_FIXTURE_DIRECTORY:fixtures,PATH:'/home/shehanp12/.cache/diginext-test-tools/usr/bin:'+process.env.PATH,TZ:'Europe/Stockholm'}})
  return {...child, logSha256:hash(child.log), leaseSha256:hash(child.evidencePath)}
}
if (phase === 'baseline') {
  assert.equal(existsSync(baselinePath),false,'Never overwrite a baseline.')
  write(join(directory,'source.json'),identity)
  const temp = mkdtempSync(join(tmpdir(),'diginext22-baseline-')), cwd = join(temp,'source')
  try {
    copyMutationWorkspace(cwd,identity.inputs)
    const groups = [
      {name:'public-domain',files:[review,restoration,concurrency,exports,'test/integration/kitReviewSchema.ts','test/integration/kitStaleReview.ts'],count:10},
      {name:'native-review',files:['test/e2e/kitReview.ts'],count:2}
    ]
    const results: { name: string; files: string[]; count: number; passed: number; log: string; lease: string; logSha256: string; leaseSha256: string }[]=[]
    for (const group of groups) {
      const r=execute(cwd,group.name,group.files)
      assert.equal(r.result.status,0,`Unmodified ${group.name} must pass. Inspect its private log.`)
      const passed=Number(/ℹ pass (\d+)/.exec(r.output)?.[1] ?? /# pass (\d+)/.exec(r.output)?.[1])
      assert.equal(passed,group.count,'Baseline must reach every intended named case.')
      results.push({...group,passed,log:r.log,lease:r.evidencePath,logSha256:r.logSha256,leaseSha256:r.leaseSha256})
    }
    assert.deepEqual(sourceIdentity().inputs,identity.inputs,'Source must remain unchanged through qualification.')
    write(baselinePath,{scope:'PRELIMINARY actual1-12 plus standalone UNRELEASED14; no13, no ordered release acceptance',inputTreeSha256:identity.inputTreeSha256,freshCases:12,reusedCases:0,groups:results})
    console.log('Preliminary Ticket22 baseline passed: 12 fresh cases.')
  }finally{rmSync(temp,{recursive:true,force:true})}
} else {
  const accepted=JSON.parse(readFileSync(baselinePath,'utf8'))
  assert.equal(accepted.inputTreeSha256,identity.inputTreeSha256,'Mutation runs require exact accepted baseline bytes.')
  const outcomes: (Mutant & { outcome: string; termination: { error: string | null; signal: string | null; status: number | null }; originalSha256: string; mutatedSha256: string; log: string; lease: string; logSha256: string; leaseSha256: string })[]=[]
  for (const plan of plans) {
    const temp=mkdtempSync(join(tmpdir(),'diginext22-mutant-')),cwd=join(temp,'source')
    try {
      copyMutationWorkspace(cwd,identity.inputs)
      const path=join(cwd,plan.file), before=readFileSync(path,'utf8')
      assert.equal(before.split(plan.before).length-1,1,`Exact mutation site required: ${plan.id}`)
      writeFileSync(path,before.replace(plan.before,plan.after))
      const mutated=readFileSync(path,'utf8');writeFileSync(join(directory,plan.id+'-source.txt'),mutated,{flag:'wx',mode:0o600})
      const r=execute(cwd,plan.id,[plan.test],plan.pattern)
      const termination=JSON.parse(readFileSync(r.evidencePath,'utf8')) as {error:string|null;signal:string|null;status:number|null}
      const outcome=classifyMutation(r.result,plan.assertion,termination)
      outcomes.push({...plan,outcome,termination,originalSha256:identity.inputs[plan.file],mutatedSha256:hash(path),log:r.log,lease:r.evidencePath,logSha256:r.logSha256,leaseSha256:r.leaseSha256})
      write(join(directory,plan.id+'-result.json'),outcomes.at(-1))
      assert.equal(outcome,'killed',`Unresolved critical mutation ${plan.id}; inspect intended assertion and classification.`)
      console.log(plan.id+': intended assertion killed')
    }finally{rmSync(temp,{recursive:true,force:true})}
  }
  assert.deepEqual(sourceIdentity().inputs,identity.inputs,'Source changed during mutation qualification.')
  write(join(directory,'mutations.json'),{scope:'Ticket22 preliminary critical public rules only; no ordered13 composition',inputTreeSha256:identity.inputTreeSha256,outcomes})
}
