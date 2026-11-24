import { BillOriginal, OriginalBillField } from './BillOriginal'
import { useEffect, useRef, useState } from 'react'
import { Plus, ReceiptText, RefreshCw } from 'lucide-react'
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
  return <section aria-label="Maintenance bills" className="space-y-4 rounded-lg border bg-card p-4">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="flex items-center gap-2 text-section"><ReceiptText aria-hidden="true" className="size-5 text-primary" /> Maintenance bills</h3>
        <p className="mt-1 text-label text-muted-foreground">Totals include VAT. Insurance is tracked separately.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {history && !error && <Button variant="outline" onClick={() => setAttempt(a => a + 1)}><RefreshCw aria-hidden="true" /> Refresh maintenance</Button>}
        <Button onClick={() => { setOriginalPath(''); setSavedBillId(null); setSaveError(null); setEdit(null); setReason(''); setForm({ requestId: crypto.randomUUID(), maintenanceDate: '', description: '', invoiceTotal: '', currency: 'SEK' }) }}><Plus aria-hidden="true" /> Add maintenance bill</Button>
      </div>
    </header>
    {error ? <div className="space-y-2"><p role="alert" className="text-destructive">{error}</p><Button onClick={() => setAttempt(a => a + 1)}>Retry maintenance</Button></div> : !history ? <p role="status" className="loading-status">Loading maintenance…</p> : <>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        <p data-testid="maintenance-lifetime" className="rounded-md border bg-accent p-3 text-label text-primary">
          <span>Lifetime maintenance including VAT:</span>{' '}<strong className="block text-metric tabular-nums">SEK {history.lifetimeTotal}</strong>
        </p>
        {history.years.map(y => <p key={y.year} data-testid={`maintenance-year-${y.year}`} className="rounded-md border bg-secondary p-3 text-label text-muted-foreground">
          <span>{y.year} maintenance including VAT:</span>{' '}<strong className="block text-metric text-foreground tabular-nums">SEK {y.total}</strong>
        </p>)}
      </div>
      {history.bills.length === 0 ? <p className="rounded-md border border-dashed p-4 text-muted-foreground">No maintenance bills yet.</p> :
        <div role="region" aria-label="Maintenance bill table" tabIndex={0} className="overflow-x-auto rounded-md border">
          <table className="w-full min-w-[38rem] text-left text-sm">
            <thead className="bg-secondary text-label text-muted-foreground"><tr><th scope="col" className="px-3 py-2">Maintenance date</th><th scope="col" className="px-3 py-2">Description</th><th scope="col" className="px-3 py-2 text-right">Invoice total incl. VAT</th><th scope="col" className="w-1/4 px-3 py-2">Recorded by</th><th scope="col" className="px-3 py-2">Actions</th></tr></thead>
            <tbody>{history.bills.map(b => <tr key={b.id} className="border-t align-top hover:bg-secondary">
              <td className="px-3 py-3 whitespace-nowrap tabular-nums">{b.maintenanceDate}</td>
              <td className="px-3 py-3 font-medium wrap-anywhere">{b.description}</td>
              <td className="px-3 py-3 text-right font-semibold whitespace-nowrap tabular-nums">SEK {b.invoiceTotal}</td>
              <td className="px-3 py-3 text-label text-muted-foreground wrap-anywhere">{b.entryActor}<time dateTime={b.entryTime} className="mt-1 block tabular-nums">{b.entryTime}</time></td>
              <td className="space-y-2 px-3 py-3">
                <div className="flex flex-wrap items-start gap-2">
                  <Button variant="outline" size="sm" onClick={() => { setOriginalPath(''); setSavedBillId(null); setEdit({ billId: b.id, revision: b.revision }); setSaveError(null); setForm({ requestId: crypto.randomUUID(), maintenanceDate: b.maintenanceDate, description: b.description, invoiceTotal: b.invoiceTotal, currency: b.currency }) }}>Edit bill</Button>
                  <BillOriginal vehicleId={vehicleId} billId={b.id} />
                </div>
                <details><summary className="cursor-pointer text-label font-medium text-primary">Bill audit history</summary><div data-testid="bill-audit" className="mt-2 space-y-2 text-label wrap-anywhere"><p>Original: {b.original.maintenanceDate} / {b.original.description} / SEK {b.original.invoiceTotal} / {b.original.entryActor} / {b.original.entryTime}</p>
                  {b.edits.map(e => <p key={e.revision}>Revision {e.revision}: {e.maintenanceDate} / {e.description} / SEK {e.invoiceTotal} / Reason: {e.reason} / {e.entryActor} / {e.entryTime}</p>)}</div></details>
              </td>
            </tr>)}</tbody>
          </table>
        </div>}
    </>}
    <Sheet open={form !== null} onOpenChange={open => { if (!open && !saving) setForm(null) }}><SheetContent><SheetHeader><SheetTitle>{edit ? 'Edit maintenance bill' : 'Add maintenance bill'}</SheetTitle></SheetHeader><SheetBody className="flex flex-col gap-4">
      {saveError && <p role="alert">{saveError}</p>}
      {form && ([['maintenanceDate', 'Maintenance date'], ['description', 'Description'], ['invoiceTotal', 'Invoice total including VAT (SEK)']] as const).map(([key, label]) => <div key={key}><Label htmlFor={`maintenance-${key}`}>{label}</Label><Input id={`maintenance-${key}`} type={key === 'maintenanceDate' ? 'date' : 'text'} value={form[key]} disabled={saving || savedBillId !== null} onChange={e => setForm({ ...form, [key]: e.target.value })} /></div>)}
      {!edit && <OriginalBillField disabled={saving} selected={originalPath} onSelect={setOriginalPath} />}
      {edit && <div><Label htmlFor="maintenance-reason">Correction reason</Label><Input id="maintenance-reason" value={reason} disabled={saving} onChange={e => setReason(e.target.value)} /></div>}
    </SheetBody><SheetFooter><Button disabled={saving} variant="outline" onClick={() => setForm(null)}>{savedBillId ? 'Close saved bill' : 'Cancel'}</Button><Button disabled={saving} onClick={save}>{savedBillId ? 'Retry original' : 'Save bill'}</Button></SheetFooter></SheetContent></Sheet>
  </section>
}
