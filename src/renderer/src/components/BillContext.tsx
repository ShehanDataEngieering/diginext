import { useEffect, useRef, useState } from 'react'
import { CalendarDays, MapPin, RefreshCw } from 'lucide-react'
import type { BillContextHistory, BillContextSelectionInput } from '@shared/ipc'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Label } from './ui/label'
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader, SheetTitle } from './ui/sheet'
import { Maintenance } from './Maintenance'
import { operationErrorMessage } from '@/lib/errors'

export function HistoricalBillContext({ vehicleId, projectId, refresh = 0 }: { vehicleId: number; projectId?: number; refresh?: number }): React.JSX.Element {
  const generation = useRef(0)
  const [history, setHistory] = useState<BillContextHistory | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [all, setAll] = useState(false)
  const [selection, setSelection] = useState<{ billId: number; input: BillContextSelectionInput } | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    const version = ++generation.current
    setHistory(null); setError(null)
    window.api.maintenance.context(vehicleId).then(h => { if (!cancelled && version === generation.current) setHistory(h) }).catch(e => { if (!cancelled && version === generation.current) setError(operationErrorMessage(e)) })
    return () => { cancelled = true }
  }, [vehicleId, attempt, refresh])
  async function save(): Promise<void> {
    if (!selection || saving) return
    setSaving(true); setSaveError(null)
    try {
      const saved = await window.api.maintenance.selectContext(vehicleId, selection.billId, selection.input)
      generation.current++; setHistory(saved); setError(null); setSelection(null)
    } catch (e) { setSaveError(operationErrorMessage(e)) }
    finally { setSaving(false) }
  }
  const stays = history?.stays.filter(s => projectId === undefined || s.projectId === projectId) ?? []
  const totals = history?.projectTotals.filter(p => projectId === undefined || p.projectId === projectId) ?? []
  return <section aria-label="Historical bill context" className="space-y-4 rounded-lg border bg-card p-4">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="flex items-center gap-2 text-section"><MapPin aria-hidden="true" className="size-5 text-primary" /> Historical bill context</h3>
        <p className="mt-1 text-label text-muted-foreground">Link vehicle bills to the project stays when the work happened.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => setAttempt(a => a + 1)}><RefreshCw aria-hidden="true" /> Refresh bill context</Button>
        {projectId !== undefined && <Button variant="outline" onClick={() => setAll(true)}>All vehicle bill history</Button>}
      </div>
    </header>
    {error ? <p role="alert" className="text-destructive">{error}</p> : !history ? <p role="status" className="loading-status">Loading bill context…</p> : <>
      {totals.length > 0 && <div className="grid gap-2 sm:grid-cols-2">
        {totals.map(p => <p key={p.projectId} data-testid="bill-project-total" className="rounded-md border bg-accent p-3 text-label">
          <span className="text-muted-foreground">{p.projectName} combined project maintenance including VAT:</span>{' '}
          <strong className="block text-section text-primary tabular-nums">SEK {p.total}</strong>
        </p>)}
      </div>}
      {stays.length > 0 && <div className="space-y-2">
        <h4 className="font-semibold">Project stays</h4>
        {stays.map(stay => <article key={stay.arrival.id} data-testid="bill-stay" className="space-y-2 rounded-md border bg-secondary p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h5 className="font-semibold">{stay.projectName} · Stay #{stay.arrival.id}</h5>
            <p className="text-label text-muted-foreground">Stay maintenance including VAT: <strong className="text-foreground tabular-nums">SEK {stay.total}</strong></p>
          </div>
          <p className="flex flex-wrap items-center gap-2 text-label text-muted-foreground">
            <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-primary" />
            <span>{stay.arrival.eventDate ?? 'Start date unknown'} (Order {stay.arrival.eventOrder}) → {stay.departure ? `${stay.departure.eventDate} (Order ${stay.departure.eventOrder})` : 'Ongoing'}</span>
            <span className="rounded-full bg-selected px-2 py-0.5 font-medium text-primary tabular-nums">{stay.days === null ? 'Unknown days' : `${stay.days} Project Days`}</span>
          </p>
          {stay.bills.length > 0 && <ul className="divide-y border-t">
            {stay.bills.map(b => <li key={b.id} className="flex flex-wrap justify-between gap-x-3 py-2 text-label">
              <span className="wrap-anywhere"><time dateTime={b.maintenanceDate} className="text-muted-foreground">{b.maintenanceDate}</time> · {b.description}</span>
              <strong className="tabular-nums">SEK {b.invoiceTotal}</strong>
            </li>)}
          </ul>}
        </article>)}
      </div>}
      <div className="space-y-2">
        <h4 className="font-semibold">Bill context status and selection history</h4>
        {history.bills.length === 0 && <p className="rounded-md border border-dashed p-3 text-muted-foreground">No maintenance bills yet.</p>}
        {history.bills.map(b => <article key={b.bill.id} data-testid={`bill-context-${b.bill.id}`} className="space-y-2 rounded-md border p-3">
          <div data-testid="bill-context-status" className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 flex-1 font-medium wrap-anywhere">{b.bill.description} <span className="text-label font-normal text-muted-foreground">· {b.bill.maintenanceDate}{b.stayId !== null && ` · Stay #${b.stayId}`}</span></p>
            <span className={b.status === 'MATCHED' ? 'rounded-full bg-success-surface px-2 py-0.5 text-label font-semibold text-success' : 'rounded-full bg-warning-surface px-2 py-0.5 text-label font-semibold text-warning'}>{b.status}</span>
            <strong className="whitespace-nowrap tabular-nums">SEK {b.bill.invoiceTotal}</strong>
          </div>
          {b.status === 'AMBIGUOUS' && <p className="text-label text-warning">Same-day movements: explicitly choose the matching stay. No time of day is inferred.</p>}
          {b.status === 'UNKNOWN' && <p className="text-label text-warning">Historical start date unknown. No context has been invented.</p>}
          {b.status === 'UNMATCHED' && <p className="text-label text-warning">No known matching historical stay.</p>}
          {b.status === 'UNRESOLVED' && <p className="text-label text-warning">Previous selection is unresolved. Explicit audited reselection is required.</p>}
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2">
            {b.candidates.length > 0 && <Button variant="outline" size="sm" onClick={() => {
              setSaveError(null); setSelection({ billId: b.bill.id, input: { requestId: crypto.randomUUID(), expectedBillRevision: b.bill.revision,
                expectedMovementRevision: history.movementRevision, expectedContextRevision: b.revision, stayId: 0, reason: '' } })
            }}>Choose matching stay</Button>}
            <details><summary className="cursor-pointer text-label font-medium text-primary">Context audit history</summary>
              <div className="mt-2 space-y-2 text-label text-muted-foreground wrap-anywhere">
                {b.events.length === 0 && <p>No staff selection recorded.</p>}
                {b.events.map(event => <p key={event.revision}>Revision {event.revision}: {event.status} · {event.stay.projectName} · Stay #{event.stay.arrival.id} · {event.stay.arrival.eventDate ?? 'Start date unknown'} → {event.stay.departure?.eventDate ?? 'Ongoing'} · Bill revision {event.billRevision} · Movement revision {event.movementRevision} · Reason: {event.reason} · {event.entryActor} · {event.entryTime}</p>)}
              </div>
            </details>
          </div>
        </article>)}
      </div>
    </>}
    <Sheet open={selection !== null} onOpenChange={open => { if (!open && !saving) setSelection(null) }}><SheetContent><SheetHeader><SheetTitle>Select historical bill context</SheetTitle></SheetHeader><SheetBody className="space-y-3">
      {saveError && <p role="alert">{saveError}</p>}
      {selection && <><Label htmlFor={`bill-stay-${vehicleId}`}>Matching historical stay</Label>
        <select id={`bill-stay-${vehicleId}`} disabled={saving} value={selection.input.stayId || ''} onChange={e => setSelection({ ...selection, input: { ...selection.input, stayId: Number(e.target.value) } })}>
          <option value="">Choose a stay explicitly</option>
          {history?.bills.find(b => b.bill.id === selection.billId)?.candidates.map(stay => <option key={stay.arrival.id} value={stay.arrival.id}>{stay.projectName} · Stay #{stay.arrival.id} · {stay.arrival.eventDate} Order {stay.arrival.eventOrder} → {stay.departure ? `${stay.departure.eventDate} Order ${stay.departure.eventOrder}` : 'Ongoing'}</option>)}
        </select>
        <Label htmlFor={`bill-context-reason-${vehicleId}`}>Selection reason</Label><Input id={`bill-context-reason-${vehicleId}`} disabled={saving} value={selection.input.reason} onChange={e => setSelection({ ...selection, input: { ...selection.input, reason: e.target.value } })} /></>}
    </SheetBody><SheetFooter><Button variant="outline" disabled={saving} onClick={() => setSelection(null)}>Cancel</Button><Button disabled={saving} onClick={save}>Save bill context</Button></SheetFooter></SheetContent></Sheet>
    <Sheet open={all} onOpenChange={open => { setAll(open); if (!open) setAttempt(a => a + 1) }}><SheetContent><SheetHeader><SheetTitle>All vehicle bill history</SheetTitle></SheetHeader><SheetBody><Maintenance vehicleId={vehicleId} onSaved={() => setAttempt(a => a + 1)} /></SheetBody></SheetContent></Sheet>
  </section>
}
