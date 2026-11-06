import { useEffect, useRef, useState } from 'react'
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
  return <section aria-label="Historical bill context" className="rounded border p-4 space-y-3">
    <h3>Historical bill context</h3>
    <p>Bills belong to the vehicle. Amounts include VAT; insurance is separate.</p>
    <Button variant="outline" onClick={() => setAttempt(a => a + 1)}>Refresh bill context</Button>
    {projectId !== undefined && <Button variant="outline" onClick={() => setAll(true)}>All vehicle bill history</Button>}
    {error ? <p role="alert">{error}</p> : !history ? <p>Loading bill context…</p> : <>
      {history.stays.filter(s => projectId === undefined || s.projectId === projectId).map(stay => <div key={stay.arrival.id} data-testid="bill-stay" className="border-t py-2">
        <h4>{stay.projectName} · Stay #{stay.arrival.id}</h4>
        <p>{stay.arrival.eventDate ?? 'Start date unknown'} (Order {stay.arrival.eventOrder}) → {stay.departure ? `${stay.departure.eventDate} (Order ${stay.departure.eventOrder})` : 'Ongoing'} · {stay.days === null ? 'Unknown days' : `${stay.days} Project Days`}</p>
        <p>Stay maintenance including VAT: SEK {stay.total}</p>
        {stay.bills.map(b => <p key={b.id}>{b.maintenanceDate} · {b.description} · SEK {b.invoiceTotal}</p>)}
      </div>)}
      {history.projectTotals.filter(p => projectId === undefined || p.projectId === projectId).map(p => <p key={p.projectId} data-testid="bill-project-total">{p.projectName} combined project maintenance including VAT: SEK {p.total}</p>)}
      <h4>Bill context status and selection history</h4>
      {history.bills.map(b => <div key={b.bill.id} data-testid={`bill-context-${b.bill.id}`} className="border-t py-2">
        <p data-testid="bill-context-status">{b.bill.maintenanceDate} · {b.bill.description} · {b.status} · SEK {b.bill.invoiceTotal}{b.stayId !== null && ` · Stay #${b.stayId}`}</p>
        {b.status === 'AMBIGUOUS' && <p>Same-day movements: explicitly choose the matching stay. No time of day is inferred.</p>}
        {b.status === 'UNKNOWN' && <p>Historical start date unknown. No context has been invented.</p>}
        {b.status === 'UNMATCHED' && <p>No known matching historical stay.</p>}
        {b.status === 'UNRESOLVED' && <p>Previous selection is unresolved. Explicit audited reselection is required.</p>}
        {b.candidates.length > 0 && <Button variant="outline" onClick={() => {
          setSaveError(null); setSelection({ billId: b.bill.id, input: { requestId: crypto.randomUUID(), expectedBillRevision: b.bill.revision,
            expectedMovementRevision: history.movementRevision, expectedContextRevision: b.revision, stayId: 0, reason: '' } })
        }}>Choose matching stay</Button>}
        <details><summary>Context audit history</summary>
          {b.events.length === 0 && <p>No staff selection recorded.</p>}
          {b.events.map(event => <p key={event.revision}>Revision {event.revision}: {event.status} · {event.stay.projectName} · Stay #{event.stay.arrival.id} · {event.stay.arrival.eventDate ?? 'Start date unknown'} → {event.stay.departure?.eventDate ?? 'Ongoing'} · Bill revision {event.billRevision} · Movement revision {event.movementRevision} · Reason: {event.reason} · {event.entryActor} · {event.entryTime}</p>)}
        </details>
      </div>)}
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
