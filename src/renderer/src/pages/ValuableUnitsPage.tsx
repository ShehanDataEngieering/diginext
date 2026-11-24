import { KitCondition } from '@/components/KitCondition'
import { KitReviewers } from '@/components/KitReviewers'
import type { KitCapabilities } from '@shared/ipc'
import { useEffect, useState } from 'react'
import type { ValuableUnit } from '@shared/ipc'
import { UnitStays } from '@/components/UnitStays'
import { Button } from '@/components/ui/button'
import { operationErrorMessage } from '@/lib/errors'

export function ValuableUnitsPage(): React.JSX.Element {
  const [capabilities, setCapabilities] = useState<KitCapabilities | null>(null)
  const [units, setUnits] = useState<ValuableUnit[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  async function load(): Promise<void> { try { const [units, capabilities] = await Promise.all([window.api.valuable.list(), window.api.kitReviewers.get()]); setUnits(units); setCapabilities(capabilities) } catch (e) { setError(operationErrorMessage(e)) } }
  useEffect(() => { void load() }, [])
  const current = units.find((u) => u.history.unit.id === selected)
  async function mark(): Promise<void> {
    if (!current) return
    setSaving(true); setError('')
    try { await window.api.valuable.set(current.history.unit.id, { valuable: !current.valuable, expectedRevision: current.history.revision }); await load() }
    catch (e) { setError(operationErrorMessage(e)) } finally { setSaving(false) }
  }
  return <section className="space-y-4"><h1 className="text-page">Valuable units</h1>
    {error && <p role="alert">{error}</p>}
    {capabilities && <KitReviewers capabilities={capabilities} onChange={setCapabilities} />}
    <label>Unit <select aria-label="Unit" disabled={saving} value={selected ?? ''} onChange={(e) => { setSelected(e.target.value ? Number(e.target.value) : null); setNotice('') }}>
      <option value="">Choose a unit</option>{units.map(({ history: { unit }, valuable }) => <option key={unit.id} value={unit.id}>{unit.serialId ?? `Quantity-only #${unit.id}`} · {unit.itemName}{valuable ? ' · Valuable' : ''}</option>)}
    </select></label>
    {current && <><p>{current.valuable ? 'Valuable individual unit' : 'Ordinary individual unit'} · Current project: {current.history.unit.projectName ?? 'Stock'}</p>
      <Button disabled={saving || current.history.unit.removedFromInventory} onClick={mark}>{current.valuable ? 'Remove valuable designation' : 'Mark valuable'}</Button>
      {current.valuable && <p>Checks apply to future movements. Earlier complete checks have not been inferred.</p>}
      {notice && <p role="status">{notice}</p>}
      {(current.valuable || current.checks.length > 0 || current.holds.length > 0) && capabilities && <KitCondition key={`${selected}:${current.history.revision}:${current.checklist.version}`} state={current} capabilities={capabilities} onSaved={(saved) => { setUnits((units) => units.map((u) => u.history.unit.id === saved.history.unit.id ? saved : u)); setNotice(saved.holds.length ? 'Physical return recorded · Review Hold' : 'Kit record saved') }} />}
      <UnitStays key={`${selected}:${current.history.revision}`} id={current.history.unit.id} /></>}
  </section>
}
