import assert from 'node:assert/strict'
import { prepareReminderDatabase } from '../support/reminders'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { launchTestDesktop } from '../support/desktop'
import { signInDesktop } from '../support/desktopAuthorization'
import { createTestAccount } from '../support/authAccount'

test('native authorized insurance saves on the selected vehicle through authenticated HTTP', { timeout: 180000 }, async () => {
  let ordinary: Awaited<ReturnType<typeof createTestAccount>> | undefined
  const d = await launchTestDesktop({ reminderOwner: true, prepareDatabase: prepareReminderDatabase })
  try {
    ordinary = await createTestAccount()
    await signInDesktop(d)
    const page = d.page
    await page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    await page.getByRole('button', { name: 'Add vehicle', exact: true }).click()
    const vehicle = page.getByRole('dialog')
    await vehicle.getByLabel('Registration number', { exact: true }).fill('RECORD30')
    await vehicle.getByLabel('Vehicle type', { exact: true }).fill('Van')
    await vehicle.getByLabel('Owner', { exact: true }).fill('Diginext')
    await vehicle.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'RECORD30', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Record insurance', exact: true }), 'missing capability: authorized vehicle insurance entry').toBeVisible()
    await page.getByRole('button', { name: 'Record insurance', exact: true }).click()
    const form = page.getByRole('dialog', { name: 'Record insurance', exact: true })
    for (const [label,value] of [['Insurance company','Fixture Insurer'],['Policy number','LOCAL-30'],['Start date','2026-01-01'],['Expiry date','2027-01-01'],['Premium (SEK)','1250.50']]) await form.getByLabel(label, { exact: true }).fill(value)
    await form.getByRole('button', { name: 'Save record', exact: true }).click()
    await expect(form).not.toBeVisible()
    await expect(page.getByTestId('insurance-current')).toContainText('Fixture Insurer / LOCAL-30 / 2026-01-01 / 2027-01-01 / SEK 1250.50')
    assert.ok(d.service.requests.some(r => r.method === 'POST' && /deadlines$/.test(r.path) && r.bearer), 'insurance must cross authenticated HTTP')
  } catch (e) { throw d.redact(e) } finally { try { await d.cleanup() } finally { await ordinary?.cleanup() } }
})

test('native records official inspection and retains completion correction history through failed save retry and restart', { timeout: 180000 }, async () => {
  const d = await launchTestDesktop({ reminderOwner: true, prepareDatabase: prepareReminderDatabase })
  try {
    await signInDesktop(d)
    const v = await d.page.evaluate(() => window.api.vehicles.create({ registrationNumber: 'INSPECT30', vehicleType: 'Van', owner: 'Diginext' }))
    await d.page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    await d.page.getByRole('button', { name: 'INSPECT30', exact: true }).click()
    await expect(d.page.getByRole('button', { name: 'Record inspection', exact: true }), 'missing capability: manually entered official inspection deadline').toBeVisible()
    await d.page.getByRole('button', { name: 'Record inspection', exact: true }).click()
    const form = d.page.getByRole('dialog', { name: 'Record inspection', exact: true })
    await form.getByLabel('Official inspection deadline', { exact: true }).fill('2026-11-01')
    await form.getByRole('button', { name: 'Save record', exact: true }).click()
    await expect(form).not.toBeVisible()
    assert.equal((await d.page.evaluate(id => window.api.deadlines.history(id), v.id)).inspection.records[0].facts.deadline, '2026-11-01')
    await expect(d.page.getByRole('button', { name: 'Complete inspection', exact: true }), 'missing capability: completion and replacement deadline together').toBeVisible()
    await d.page.getByRole('button', { name: 'Complete inspection', exact: true }).click()
    const complete = d.page.getByRole('dialog', { name: 'Complete inspection', exact: true })
    await complete.getByLabel('Official inspection deadline', { exact: true }).fill('2028-04-17')
    await complete.getByRole('button', { name: 'Save record', exact: true }).click()
    await expect(complete.getByRole('alert'), 'completion date is required together with the new deadline').toContainText('together')
    await complete.getByLabel('Completion date', { exact: true }).fill('2026-11-01')
    await d.database.db.exec("CREATE FUNCTION fail_deadline_late() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Controlled late failure'; END $$; CREATE CONSTRAINT TRIGGER fail_deadline_late AFTER INSERT ON vehicle_deadline_records DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fail_deadline_late();")
    await complete.getByRole('button', { name: 'Save record', exact: true }).click()
    await expect(complete.getByRole('alert'), 'late DB fault must keep the form actionable').toContainText('Inventory service is unavailable')
    await expect(complete.getByLabel('Official inspection deadline', { exact: true })).toHaveValue('2028-04-17')
    await expect(complete.getByLabel('Completion date', { exact: true })).toHaveValue('2026-11-01')
    assert.equal((await d.page.evaluate(id => window.api.deadlines.history(id), v.id)).inspection.records.length, 1, 'late failure rolls back the entire completion')
    await d.database.db.exec('DROP TRIGGER fail_deadline_late ON vehicle_deadline_records; DROP FUNCTION fail_deadline_late();')
    await complete.getByRole('button', { name: 'Save record', exact: true }).click()
    await expect(complete).not.toBeVisible()
    await d.page.getByRole('button', { name: 'Correct inspection', exact: true }).click()
    const correction = d.page.getByRole('dialog', { name: 'Correct inspection', exact: true })
    await correction.getByLabel('Official inspection deadline', { exact: true }).fill('2028-05-19')
    await correction.getByRole('button', { name: 'Save record', exact: true }).click()
    await expect(correction.getByRole('alert'), 'reasonless correction is refused').toContainText('reason')
    await correction.getByLabel('Correction reason', { exact: true }).fill('Official notice checked')
    await correction.getByRole('button', { name: 'Save record', exact: true }).click()
    await expect(correction).not.toBeVisible()
    await d.restart()
    await expect(d.page.getByRole('heading', { name: 'Main inventory', exact: true })).toBeVisible({ timeout: 30000 })
    await d.page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    await d.page.getByRole('button', { name: 'INSPECT30', exact: true }).click()
    await expect(d.page.getByTestId('inspection-current')).toHaveText('2028-05-19 / Completed: 2026-11-01')
    await d.page.getByText('Inspection audit history', { exact: true }).click()
    for (const text of ['2026-11-01','2028-04-17','2028-05-19','Official notice checked',d.email]) await expect(d.page.getByTestId('inspection-audit')).toContainText(text)

  } catch (e) { throw d.redact(e) } finally { await d.cleanup() }
})
