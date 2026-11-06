import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { phoneIdentity } from '../support/phoneIdentity'
import { copyMutationWorkspace } from '../support/mutationWorkspace'
import { runHeavyChild } from '../support/heavyLease'
import { classifyMutation } from '../support/mutationResult'

const browser = 'test/e2e/unknownCode.ts', ui = 'src/phone/main.tsx', api = 'src/phone/api.ts'
type Change = { file: string; before: string; after: string }
type Plan = { id: string; changes: Change[]; pattern: string; failure: string }
const empty = "if (!matches.length) { setMessage('Asset not found. Skip and continue; register on desktop.'); return }"
const absent = "setMessage('Asset not found. Skip and continue; register on desktop.'); return }"
const scanCatch = '} catch (e) { if (current === generation.current) fail(e) }\n    finally { if (current === generation.current) setBusy(false) }\n  }\n  const save'
const plans: Plan[] = [
  { id: 'unknown-as-found', changes: [{ file: ui, before: empty, after: "if (!matches.length) { setUnit((await request<ItemUnitWithDetails[]>('item-units'))[0]); " + absent }], pattern: '^known unknown known', failure: 'unknown must not expose an unrelated found unit or mobile registration' },
  { id: 'unknown-mints-identity', changes: [{ file: ui, before: empty, after: "if (!matches.length) { const template = (await request<ItemUnitWithDetails[]>('item-units'))[0]; await request('item-units', 'POST', { itemId: template.itemId, serialId: crypto.randomUUID(), assignedProjectId: null, status: 'Available', auditDate: null, remarks: null, photoEvidenceRef: null }); " + absent }], pattern: '^known unknown known', failure: 'unknown leaves full public inventory and histories unchanged' },
  { id: 'unknown-moves-unrelated-unit', changes: [{ file: ui, before: empty, after: "if (!matches.length) { const wrong = (await request<ItemUnitWithDetails[]>('item-units')).find(u => u.assignedProjectId === null)!; await request(`item-units/${wrong.id}/assignment`, 'POST', { serialId: wrong.serialId, toProjectId: Number(project), optionalPhotoRef: null, movement: { requestId: crypto.randomUUID(), expectedRevision: wrong.movementRevision, fromProjectId: null, eventDate: '2026-11-05', eventOrder: 2, assignedBy: { kind: 'name', name: 'Unrelated assignment' }, reason: '' } }); " + absent }], pattern: '^known unknown known', failure: 'unknown leaves full public inventory and histories unchanged' },
  { id: 'unknown-loses-project', changes: [{ file: ui, before: empty, after: "if (!matches.length) { setProject(''); " + absent }], pattern: '^known unknown known', failure: 'unknown must retain the selected destination' },
  { id: 'cancel-saves-decoded-unit', changes: [{ file: ui, before: "else { clear(); setMessage('Skipped. Ready for next scan.') }", after: "else { await save(); clear(); setMessage('Skipped. Ready for next scan.') }" }], pattern: '^known unknown known', failure: 'cancel decoded known unit remains write-free' },
  { id: 'lookup-transport-claims-save', changes: [{ file: api, before: "reading ? 'Network interrupted. Read failed. Retry online.'", after: "false ? 'Network interrupted. Read failed. Retry online.'" }], pattern: '^lookup transport', failure: 'read transport failure must identify lookup retry without claiming a save' },
  { id: 'lookup-failure-becomes-absent', changes: [{ file: ui, before: scanCatch, after: scanCatch.replace('fail(e)', "setMessage('Asset not found. Skip and continue; register on desktop.')") }], pattern: '^lookup transport', failure: 'read transport failure must identify lookup retry without claiming a save' },
  { id: 'lookup-service-claims-save', changes: [{ file: api, before: "reading ? 'Read unavailable. Retry online.'", after: "false ? 'Read unavailable. Retry online.'" }], pattern: '^lookup service', failure: 'HTTP read failure must not be described as a save or absent asset' },
  { id: 'lookup-auth-becomes-absent', changes: [{ file: ui, before: scanCatch, after: scanCatch.replace('fail(e)', "setMessage(e instanceof ServiceFailure && e.status === 401 ? 'Asset not found.' : 'Lookup failed.')") }], pattern: '^lookup authentication', failure: 'actual provider denial must never become not-found' },
  { id: 'failed-write-claims-success', changes: [{ file: ui, before: "setMessage(e instanceof ServiceFailure ? e.message", after: "setMessage(true ? 'Assignment saved. Ready for next scan.' : e instanceof ServiceFailure ? e.message" }], pattern: '^unknown continuation distinguishes', failure: 'failed write after unknown cannot claim not-found or success' },
  { id: 'retry-creates-new-request', changes: [{ file: ui, before: "'POST', pending.current)", after: "'POST', { ...pending.current!, movement: { ...pending.current!.movement, requestId: crypto.randomUUID() } })" }], pattern: '^unknown continuation distinguishes', failure: 'stable retry after unknown must report the one actual save' },
  { id: 'renamed-second-read-accepted', changes: [{ file: ui, before: 'state.history.unit.id !== matches[0].id || state.history.unit.serialId !== code', after: 'false' }], pattern: '^unknown continuation refuses', failure: 'renamed identity after unknown must fail before selecting a unit' }
]
const directory = process.env.DIGINEXT_UNKNOWN_REPORT_DIRECTORY
assert.ok(directory && isAbsolute(directory), 'select a new absolute owned unknown-code report directory')
assert.equal(process.env.DIGINEXT_TEST_CONFIG, '/home/shehanp12/Projects/test/diginext/.env.test.local')
const phase = process.env.DIGINEXT_UNKNOWN_PHASE ?? 'baseline'
assert.ok(['baseline', 'mutate'].includes(phase))
const identity = phoneIdentity(), hash = (b: string | Buffer) => createHash('sha256').update(b).digest('hex')
if (phase === 'baseline') { mkdirSync(directory); writeFileSync(join(directory, 'input-map.json'), JSON.stringify(identity, null, 2)) }
assert.deepEqual(JSON.parse(readFileSync(join(directory, 'input-map.json'), 'utf8')).inputs, identity.inputs)
const transform = (bytes: string, c: Change) => { assert.equal(bytes.split(c.before).length, 2, `unique anchor ${c.before}`); return bytes.replace(c.before, c.after) }
for (const p of plans) for (const c of p.changes) transform(readFileSync(c.file, 'utf8'), c)
const temporary = mkdtempSync(join(tmpdir(), 'diginext28-')), workspace = join(temporary, 'source')
const environment = { DIGINEXT_TEST_CONFIG: process.env.DIGINEXT_TEST_CONFIG, DIGINEXT_TEST_FIXTURE_DIRECTORY: join(directory, 'fixtures'), TZ: 'Europe/Stockholm' }
const run = (name: string, args: string[]) => runHeavyChild({ cwd: workspace, directory, name, args, environment, timeout: 600000 })
const passed = (output: string) => [...output.matchAll(/^✔ (.+?) \([\d.]+ms\)$/gm)].map(m => m[1])
try {
  copyMutationWorkspace(workspace, identity.inputs)
  if (phase === 'baseline') {
    const report = { identity: identity.inputTreeSha256, scope: '7 Ticket28 cases; 12 checked25 regression cases freshly executed separately; Linux controlled camera only', groups: [] as any[], complete: false }
    for (const [name, args, count] of [
      ['types', ['--import', 'tsx', 'test/support/phoneChecks.ts', '--child', 'types'], 0],
      ['bundles', ['--import', 'tsx', 'test/support/phoneChecks.ts', '--child', 'bundles'], 0],
      ['offline', ['--import', 'tsx', 'test/support/phoneChecks.ts', '--child', 'offline'], 0],
      ['unknown-browser', ['--import', 'tsx', '--test', browser], 7],
      ['known-browser', ['--import', 'tsx', '--test', '--test-concurrency=1', 'test/e2e/phone.ts', 'test/e2e/phoneReview.ts'], 8],
      ['known-http', ['--import', 'tsx', '--test', '--test-concurrency=1', 'test/integration/phoneAssignment.ts', 'test/integration/phoneCleanup.ts'], 4]
    ] as [string, string[], number][]) {
      assert.deepEqual(phoneIdentity().inputs, identity.inputs)
      const child = run(name, args)
      const group = { name, status: child.result.status, count, qualifiedTitles: passed(child.output), lease: child.lease, logSha256: hash(child.output) }
      report.groups.push(group); writeFileSync(join(directory, 'baseline.json'), JSON.stringify(report, null, 2))
      assert.equal(child.result.status, 0, `baseline ${name}`)
      if (count) { assert.match(child.output, new RegExp(`tests ${count}\\b`)); assert.equal(group.qualifiedTitles.length, count); assert.equal(/(?:skipped|cancelled) [1-9]/.test(child.output), false) }
      console.log(`GREEN ${name}: ${count || 'checks'}`)
    }
    report.complete = true; writeFileSync(join(directory, 'baseline.json'), JSON.stringify(report, null, 2))
  } else {
    const baseline = JSON.parse(readFileSync(join(directory, 'baseline.json'), 'utf8'))
    assert.equal(baseline.complete, true); assert.equal(baseline.identity, identity.inputTreeSha256)
    assert.equal(existsSync(join(directory, 'mutations.json')), false, 'preserve every mutation attempt')
    const report = { identity: identity.inputTreeSha256, scope: '12 targeted unknown/retry/failure/cancellation regressions; intended assertions only', mutations: [] as any[], complete: false }
    for (const plan of plans) {
      assert.deepEqual(phoneIdentity().inputs, identity.inputs)
      assert.ok(baseline.groups.some((g: any) => g.qualifiedTitles.some((title: string) => new RegExp(plan.pattern).test(title))))
      const originals = plan.changes.map(change => ({ change, bytes: readFileSync(join(workspace, change.file), 'utf8') }))
      for (const { change, bytes } of originals) writeFileSync(join(workspace, change.file), transform(bytes, change))
      try {
        const child = run(plan.id, ['--import', 'tsx', '--test', `--test-name-pattern=${plan.pattern}`, browser])
        const executed = /tests 1\b/.test(child.output) && !/(?:skipped|cancelled) [1-9]/.test(child.output)
        const outcome = child.result.status === 124 ? 'timed-out' : executed ? classifyMutation(child.result, plan.failure) : 'uncovered'
        report.mutations.push({ ...plan, executed, outcome, transforms: originals.map(({ change, bytes }) => ({ file: change.file, originalSha256: hash(bytes), transformedSha256: hash(readFileSync(join(workspace, change.file))) })), lease: child.lease, logSha256: hash(child.output) })
        writeFileSync(join(directory, 'mutations.json'), JSON.stringify(report, null, 2)); console.log(`${outcome}: ${plan.id}`)
      } finally { for (const { change, bytes } of originals) writeFileSync(join(workspace, change.file), bytes) }
    }
    report.complete = true; writeFileSync(join(directory, 'mutations.json'), JSON.stringify(report, null, 2))
    assert.equal(report.mutations.every(m => m.outcome === 'killed'), true, 'resolve every critical non-equivalent survivor/uncovered/invalid attempt')
  }
  assert.deepEqual(phoneIdentity().inputs, identity.inputs)
} finally { rmSync(temporary, { recursive: true, force: true }) }
