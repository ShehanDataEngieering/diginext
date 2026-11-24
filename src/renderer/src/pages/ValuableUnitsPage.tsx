import { KitCondition } from '@/components/KitCondition'
import { KitReviewers } from '@/components/KitReviewers'
import type { KitCapabilities } from '@shared/ipc'
import { useEffect, useState } from 'react'
import { ClipboardCheck, MapPin, Search, ShieldAlert } from 'lucide-react'
import type { ValuableUnit } from '@shared/ipc'
import { UnitStays } from '@/components/UnitStays'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { operationErrorMessage } from '@/lib/errors'

export function ValuableUnitsPage(): React.JSX.Element {
  const [capabilities, setCapabilities] = useState<KitCapabilities | null>(null)
  const [units, setUnits] = useState<ValuableUnit[]>([])
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [permissionError, setPermissionError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  async function loadUnits(): Promise<void> {
    setError('')
    try { setUnits(await window.api.valuable.list()) }
    catch (e) { setError(operationErrorMessage(e)) }
  }
  async function loadPermissions(): Promise<void> {
    setPermissionError('')
    try { setCapabilities(await window.api.kitReviewers.get()) }
    catch (e) { setCapabilities(null); setPermissionError(operationErrorMessage(e)) }
  }
  useEffect(() => { void loadUnits(); void loadPermissions() }, [])
  const current = units.find((u) => u.history.unit.id === selected)
  const query = search.trim().toLowerCase()
  const matches = units.filter(({ history: { unit } }) =>
    [unit.serialId, unit.itemName, unit.projectName].some((text) => text?.toLowerCase().includes(query))
  )
  const choices = current && !matches.includes(current) ? [...matches, current] : matches
  async function mark(): Promise<void> {
    if (!current) return
    setSaving(true); setError('')
    try { await window.api.valuable.set(current.history.unit.id, { valuable: !current.valuable, expectedRevision: current.history.revision }); await loadUnits() }
    catch (e) { setError(operationErrorMessage(e)) } finally { setSaving(false) }
  }
  return <section className="max-w-5xl space-y-4">
    <h1 className="flex items-center gap-2 text-page"><ClipboardCheck aria-hidden="true" className="size-6 text-primary" /> Valuable units</h1>
    {error && <p role="alert" className="rounded-md bg-destructive-surface p-3 text-destructive">{error}</p>}
    {permissionError && <div className="flex flex-wrap items-center gap-2 rounded-md bg-warning-surface p-3 text-warning">
      <p role="alert">Kit reviewer permissions could not be loaded. {permissionError}</p>
      <Button variant="outline" onClick={loadPermissions}>Retry kit permissions</Button>
    </div>}
    <div className="space-y-3 rounded-lg border bg-secondary p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-label font-semibold">Find a unit
          <span className="relative mt-1 block">
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" placeholder="Serial/ID, item or project" className="pl-8" value={search} onChange={(e) => setSearch(e.target.value)} />
          </span>
        </label>
        <label className="block text-label font-semibold">Unit
          <select aria-label="Unit" className="mt-1 block h-8 w-full rounded-md bg-background font-normal" disabled={saving} value={selected ?? ''} onChange={(e) => { setSelected(e.target.value ? Number(e.target.value) : null); setNotice('') }}>
            <option value="">Choose a unit</option>
            {[true, false].map((valuable) => {
              const group = choices.filter((entry) => entry.valuable === valuable)
              return group.length > 0 && <optgroup key={String(valuable)} label={valuable ? 'Valuable units' : 'Other units'}>
                {group.map(({ history: { unit } }) => <option key={unit.id} value={unit.id}>{unit.serialId ?? `Quantity-only #${unit.id}`} · {unit.itemName}{valuable ? ' · Valuable' : ''}</option>)}
              </optgroup>
            })}
          </select>
        </label>
      </div>
      {query && matches.length === 0 && <p role="status" className="text-label text-muted-foreground">No units match that search.</p>}
      {current && <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex flex-wrap items-center gap-2 text-label">
          <span className="rounded-full bg-selected px-2 py-0.5 font-semibold text-primary">{current.valuable ? 'Valuable individual unit' : 'Ordinary individual unit'}</span>{' · '}
          <MapPin aria-hidden="true" className="size-4 text-primary" /><span>Current project: {current.history.unit.projectName ?? 'Stock'}</span>
        </p>
        {current.holds.length > 0 && <p className="flex items-center gap-1.5 rounded-full bg-warning-surface px-2 py-0.5 text-label font-semibold text-warning"><ShieldAlert aria-hidden="true" className="size-4" /> Review hold</p>}
      </div>}
    </div>
    {capabilities && <KitReviewers capabilities={capabilities} onChange={setCapabilities} />}
    {current && <>
      <Button disabled={saving || current.history.unit.removedFromInventory} onClick={mark}>{current.valuable ? 'Remove valuable designation' : 'Mark valuable'}</Button>
      {current.valuable && <p>Checks apply to future movements. Earlier complete checks have not been inferred.</p>}
      {notice && <p role="status">{notice}</p>}
      {(current.valuable || current.checks.length > 0 || current.holds.length > 0) && capabilities && <KitCondition key={`${selected}:${current.history.revision}:${current.checklist.version}`} state={current} capabilities={capabilities} onSaved={(saved) => { setUnits((units) => units.map((u) => u.history.unit.id === saved.history.unit.id ? saved : u)); setNotice(saved.holds.length ? 'Physical return recorded · Review Hold' : 'Kit record saved') }} />}
      <UnitStays key={`${selected}:${current.history.revision}`} id={current.history.unit.id} /></>}
  </section>
}
