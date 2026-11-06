import { BillOriginal, OriginalBillField } from './BillOriginal'
import { useEffect, useRef, useState } from 'react'
import type { MaintenanceHistory, MaintenanceInput } from '@shared/ipc'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Label } from './ui/label'
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader, SheetTitle } from './ui/sheet'
import { operationErrorMessage } from '@/lib/errors'

export function Maintenance({ vehicleId, onSaved }: { vehicleId: number; onSaved?: () => void }): React.JSX.Element {
  const generation = useRef(0)
  const [history, setHistory] = useState<MaintenanceHistory | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [form, setForm] = useState<MaintenanceInput | null>(null)
  const [edit, setEdit] = useState<{ billId: number; revision: number } | null>(null)
  const [reason, setReason] = useState('')
  const [originalPath, setOriginalPath] = useState('')
  const [savedBillId, setSavedBillId] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    const requestGeneration = ++generation.current
    setError(null)
    window.api.maintenance.history(vehicleId).then(h => { if (!cancelled && requestGeneration === generation.current) setHistory(h) }).catch(e => { if (!cancelled && requestGeneration === generation.current) setError(operationErrorMessage(e)) })
    return () => { cancelled = true }
  }, [vehicleId, attempt])
  async function save(): Promise<void> {
    if (!form || saving) return
    setSaving(true); setSaveError(null)
    try {
      const saved = savedBillId && history ? history : edit ? await window.api.maintenance.edit(vehicleId, edit.billId, { ...form, expectedRevision: edit.revision, reason }) : await window.api.maintenance.create(vehicleId, form)
      generation.current += 1
      setHistory(saved); setError(null)
      onSaved?.()
      if (!edit && originalPath) {
        const billId = savedBillId ?? saved.bills.find(b => b.requestId === form.requestId)?.id
        if (!billId) throw new Error('Bill saved. Refresh maintenance before attaching its original.')
        setSavedBillId(billId)
        try { await window.api.billOriginals.upload(vehicleId, billId, originalPath) }
        catch (e) { throw new Error(`Bill saved. Original upload not confirmed. ${operationErrorMessage(e)} Retry the original or close this form.`) }
      }
      setForm(null)
    }
    catch (e) { setSaveError(operationErrorMessage(e)) }
    finally { setSaving(false) }
  }
  return <section className="rounded-md border p-4">
    <div className="flex items-center justify-between"><h3>Maintenance bills</h3><Button onClick={() => { setOriginalPath(''); setSavedBillId(null); setSaveError(null); setEdit(null); setReason(''); setForm({ requestId: crypto.randomUUID(), maintenanceDate: '', description: '', invoiceTotal: '', currency: 'SEK' }) }}>Add maintenance bill</Button></div>
    <p className="text-sm text-muted-foreground">SEK invoice totals including VAT. Insurance is separate. Original bills are optional. Historical stay context is shown separately; bill creation does not require context.</p>
    {error ? <div><p role="alert">{error}</p><Button onClick={() => setAttempt(a => a + 1)}>Retry maintenance</Button></div> : !history ? <p>Loading maintenance…</p> : <>
      <Button variant="outline" onClick={() => setAttempt(a => a + 1)}>Refresh maintenance</Button>
      <p data-testid="maintenance-lifetime">Lifetime maintenance including VAT: SEK {history.lifetimeTotal}</p>
      {history.years.map(y => <p key={y.year} data-testid={`maintenance-year-${y.year}`}>{y.year} maintenance including VAT: SEK {y.total}</p>)}
      {history.bills.length === 0 ? <p>No maintenance bills yet.</p> : <table className="w-full text-left text-sm"><thead><tr><th>Maintenance date</th><th>Description</th><th>Invoice total including VAT</th><th>Recorded by / time</th><th>Corrections</th></tr></thead><tbody>
        {history.bills.map(b => <tr key={b.id}><td>{b.maintenanceDate}</td><td className="break-words">{b.description}</td><td>SEK {b.invoiceTotal}</td><td>{b.entryActor} / {b.entryTime}</td><td><Button onClick={() => { setOriginalPath(''); setSavedBillId(null); setEdit({ billId: b.id, revision: b.revision }); setReason(''); setSaveError(null); setForm({ requestId: crypto.randomUUID(), maintenanceDate: b.maintenanceDate, description: b.description, invoiceTotal: b.invoiceTotal, currency: b.currency }) }}>Edit bill</Button>
          <BillOriginal vehicleId={vehicleId} billId={b.id} /><details><summary>Bill audit history</summary><div data-testid="bill-audit"><p>Original: {b.original.maintenanceDate} / {b.original.description} / SEK {b.original.invoiceTotal} / {b.original.entryActor} / {b.original.entryTime}</p>
          {b.edits.map(e => <p key={e.revision}>Revision {e.revision}: {e.maintenanceDate} / {e.description} / SEK {e.invoiceTotal} / Reason: {e.reason} / {e.entryActor} / {e.entryTime}</p>)}</div></details></td></tr>)}
      </tbody></table>}
    </>}
    <Sheet open={form !== null} onOpenChange={open => { if (!open && !saving) setForm(null) }}><SheetContent><SheetHeader><SheetTitle>{edit ? 'Edit maintenance bill' : 'Add maintenance bill'}</SheetTitle></SheetHeader><SheetBody className="flex flex-col gap-4">
      {saveError && <p role="alert">{saveError}</p>}
      {form && ([['maintenanceDate', 'Maintenance date'], ['description', 'Description'], ['invoiceTotal', 'Invoice total including VAT (SEK)']] as const).map(([key, label]) => <div key={key}><Label htmlFor={`maintenance-${key}`}>{label}</Label><Input id={`maintenance-${key}`} type={key === 'maintenanceDate' ? 'date' : 'text'} value={form[key]} disabled={saving || savedBillId !== null} onChange={e => setForm({ ...form, [key]: e.target.value })} /></div>)}
      {!edit && <OriginalBillField disabled={saving} selected={originalPath} onSelect={setOriginalPath} />}
      {edit && <div><Label htmlFor="maintenance-reason">Correction reason</Label><Input id="maintenance-reason" value={reason} disabled={saving} onChange={e => setReason(e.target.value)} /></div>}
    </SheetBody><SheetFooter><Button disabled={saving} variant="outline" onClick={() => setForm(null)}>{savedBillId ? 'Close saved bill' : 'Cancel'}</Button><Button disabled={saving} onClick={save}>{savedBillId ? 'Retry original' : 'Save bill'}</Button></SheetFooter></SheetContent></Sheet>
  </section>
}
