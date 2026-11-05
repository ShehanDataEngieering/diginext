import assert from 'node:assert/strict'
import { expect } from 'playwright/test'
import type { launchTestDesktop } from './desktop'

type TestDesktop = Awaited<ReturnType<typeof launchTestDesktop>>

export async function signInDesktop(desktop: TestDesktop): Promise<void> {
  await desktop.page.getByLabel('Email', { exact: true }).fill(desktop.email)
  await desktop.page.getByLabel('Password', { exact: true }).fill(desktop.password)
  await desktop.page.getByRole('button', { name: 'Sign In', exact: true }).click()
  await expect(desktop.page.getByRole('heading', { name: 'Main inventory' })).toBeVisible({ timeout: 30_000 })
}

/** Hold delivery of real Auth HTTP responses, without replacing application decisions. */
export async function delayProviderVerification(desktop: TestDesktop, options: { firstOnly?: boolean } = {}) {
  await desktop.electron.evaluate((_electron, firstOnly) => {
    const original = globalThis.fetch
    let release!: () => void
    const held = new Promise<void>((resolve) => { release = resolve })
    let captured = false
    Reflect.set(globalThis, '__diginextAuthResponse', { original, release, received: false })
    globalThis.fetch = async (input, init) => {
      const shouldDelay = String(input).endsWith('/auth/v1/user') && (!firstOnly || !captured)
      if (shouldDelay) captured = true
      const response = await original(input, init)
      if (shouldDelay) {
        Reflect.get(globalThis, '__diginextAuthResponse').received = true
        await held
      }
      return response
    }
  }, options.firstOnly === true)
  return {
    waitUntilReceived: () => expect.poll(() => desktop.electron.evaluate(() => Reflect.get(globalThis, '__diginextAuthResponse').received), { timeout: 30_000 }).toBe(true),
    release: () => desktop.electron.evaluate(() => Reflect.get(globalThis, '__diginextAuthResponse').release()),
    restore: () => desktop.electron.evaluate(() => {
      const state = Reflect.get(globalThis, '__diginextAuthResponse')
      if (state) { state.release(); globalThis.fetch = state.original }
      Reflect.deleteProperty(globalThis, '__diginextAuthResponse')
    })
  }
}

/** Check every protected preload operation. Inputs remain bounded if a guard mutant admits them. */
export async function assertProtectedOperationsDenied(desktop: TestDesktop): Promise<void> {
  // Control only the external OS picker so a removed guard cannot strand a native test.
  await desktop.electron.evaluate(({ dialog }) => {
    dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] })
  })
  const results = await desktop.page.evaluate(async () => {
    const api = window.api
    const item = { category: 'Test', name: 'Anonymous action', initialStock: 0 }
    const project = { name: 'Anonymous site', location: null, updatedBy: null, lastUpdatedDate: null }
    const unit = { itemId: -1, serialId: null, assignedProjectId: null, auditDate: null, remarks: null, status: 'Available' as const, photoEvidenceRef: null }
    const userId = '00000000-0000-0000-0000-000000000000'
    const operations: [string, () => Promise<unknown>][] = [
      ['projects.list', () => api.projects.list()],
      ['projects.create', () => api.projects.create(project)],
      ['projects.update', () => api.projects.update(-1, project)],
      ['projects.setStatus', () => api.projects.setStatus(-1, 'completed')],
      ['items.list', () => api.items.list()],
      ['items.create', () => api.items.create(item)],
      ['items.update', () => api.items.update(-1, item)],
      ['items.delete', () => api.items.delete(-1)],
      ['itemUnits.list', () => api.itemUnits.list()],
      ['itemUnits.create', () => api.itemUnits.create(unit)],
      ['itemUnits.update', () => api.itemUnits.update(-1, unit)],
      ['itemUnits.delete', () => api.itemUnits.delete(-1)],
      ['itemUnits.move', () => api.itemUnits.move({ unitIds: [], toProjectId: null, date: '2026-11-05', transferredBy: null, authorizedBy: null, notes: null })],
      ['dashboard.rollup', () => api.dashboard.rollup()],
      ['excel.exportProject', () => api.excel.exportProject(-1)],
      ['excel.importProject', () => api.excel.importProject('/does-not-exist.xlsx', -1)],
      ['excel.exportHandover', () => api.excel.exportHandover(-1)],
      ['dialog.openFile', () => api.dialog.openFile()],
      ['transfers.list', () => api.transfers.list()],
      ['transfers.byProject', () => api.transfers.byProject(-1)],
      ['handovers.list', () => api.handovers.list()],
      ['handovers.byProject', () => api.handovers.byProject(-1)],
      ['handovers.create', () => api.handovers.create({ projectId: -1, handoverDate: '2026-11-05', handedOverBy: null, receivedBy: null, notes: null, signatureRef: null, items: [] })],
      ['photos.import', () => api.photos.import('/not-a-photo.txt')],
      ['photos.read', () => api.photos.read('not-a-managed-photo')],
      ['photoLog.list', () => api.photoLog.list()],
      ['photoLog.create', () => api.photoLog.create({ label: 'Anonymous photo', photoEvidenceRef: 'not-a-managed-photo', projectId: null })],
      ['photoLog.delete', () => api.photoLog.delete(-1)],
      ['photoLog.setProject', () => api.photoLog.setProject(-1, null)],
      ['users.list', () => api.users.list('caller-controlled-identity')],
      ['users.create', () => api.users.create('caller-controlled-identity', { email: 'invalid-email', password: '' })],
      ['users.delete', () => api.users.delete('caller-controlled-identity', userId)],
      ['users.setPassword', () => api.users.setPassword('caller-controlled-identity', userId, '')],
      ['users.setDisabled', () => api.users.setDisabled('caller-controlled-identity', userId, true)],
      ['db.backupNow', () => api.db.backupNow()],
      ['db.listBackups', () => api.db.listBackups()],
      ['db.restoreBackup', () => api.db.restoreBackup('/does-not-exist')]
    ]
    return Promise.all(operations.map(async ([name, operation]) => {
      try { await operation(); return { name, result: 'allowed' } }
      catch (error) { return { name, result: error instanceof Error ? error.message : String(error) } }
    }))
  })
  for (const { name, result } of results) assert.match(result, /Not authorized/, `${name} must reject at the main-process authorization boundary`)
}
