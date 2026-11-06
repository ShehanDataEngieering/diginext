import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { valuableFixture } from '../support/valuable'

test('a protected account change invalidates earlier provider verification before a privileged kit write', { timeout: 120000 }, async () => {
  let target = '', holding = false
  let entered!: () => void, release!: () => void
  const received = new Promise<void>((resolve) => { entered = resolve })
  const gate = new Promise<void>((resolve) => { release = resolve })
  const r = await valuableFixture({ accountsFetch: async (input, init) => {
    const response = await fetch(input, init)
    if (holding && init?.method === 'GET' && new URL(String(input)).pathname.endsWith(`/${target}`)) {
      assert.equal(response.status, 200, 'the paused provider lookup must really verify the owned active reviewer')
      entered(); await gate
    }
    return response
  } })
  let pending: Promise<Response> | undefined
  try {
    await r.save('/v1/kit-reviewers', 'POST', { requestId: randomUUID(), subject: r.reviewer.id, designated: true, reason: 'Kit review duty' })
    target = r.reviewer.id; holding = true
    pending = r.request(`/v1/valuable-units/${r.unit.id}/checklist`, 'POST', { expectedVersion: 0, components: ['Stale actor component'] }, 2)
    await received
    const disabled = await r.request(`/v1/users/${r.reviewer.id}/disabled`, 'PATCH', { disabled: true })
    assert.equal(disabled.status, 200, 'owner must really disable the protected reviewer while verification is paused')
    release()
    assert.equal((await pending).status, 403, 'completed account mutation must invalidate earlier principal verification before the kit write')
  } finally { release(); await pending?.catch(() => undefined); await r.cleanup() }
})


test('reviewer designation rejects a completed ordinary password change after its target lookup began', { timeout: 120000 }, async () => {
  let target = '', holding = false
  let entered!: () => void, release!: () => void
  const received = new Promise<void>((resolve) => { entered = resolve })
  const gate = new Promise<void>((resolve) => { release = resolve })
  const r = await valuableFixture({ accountsFetch: async (input, init) => {
    const response = await fetch(input, init)
    if (holding && init?.method === 'GET' && new URL(String(input)).pathname.endsWith(`/${target}`)) {
      assert.equal(response.status, 200, 'the paused target lookup forwards a real active owned account')
      entered(); await gate
    }
    return response
  } })
  let pending: Promise<Response> | undefined
  try {
    target = r.reviewer.id; holding = true
    pending = r.request('/v1/kit-reviewers', 'POST', { requestId: randomUUID(), subject: target, designated: true, reason: 'Appointment against verified target' })
    await received
    const reset = await r.request(`/v1/users/${target}/password`, 'PATCH', { password: `Test-${randomUUID()}-aA1!` }, 1)
    assert.equal(reset.status, 200, 'ordinary management of the not-yet-protected account must really complete')
    release()
    assert.equal((await pending).status, 409, 'designation must reject a completed password mutation after the target verification began')
  } finally { release(); await pending?.catch(() => undefined); await r.cleanup() }
})
