import { useEffect, useRef, useState } from 'react'
import type { AppUser, Project, VehicleHistory, VehicleMoveInput, VehicleMovement } from '@shared/ipc'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Label } from './ui/label'
import { Sheet, SheetHeader, SheetTitle, SheetBody, SheetFooter, SheetContent } from './ui/sheet'
import { operationErrorMessage } from '@/lib/errors'
import { HistoricalBillContext } from './BillContext'

export function StayHistory({ history, projectId, onCorrect }: { history: VehicleHistory; projectId?: number; onCorrect?: (m: VehicleMovement) => void }): React.JSX.Element {
  return <section aria-label="Project stays" className="space-y-3 rounded-lg border bg-card p-4">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h3 className="text-section text-primary">Project stays · Project Days</h3>
      <p className="text-label text-muted-foreground">Today: {history.today} (Europe/Stockholm)</p>
    </div>
    {history.stays.length === 0 && <p>No project stays yet.</p>}
    {history.stays.filter((s) => projectId === undefined || s.projectId === projectId).map((stay) => <div key={stay.arrival.id} className="space-y-1 rounded-md border bg-secondary px-3 py-2 text-sm">
      <strong>{stay.projectName}</strong>
      <p className="text-muted-foreground">{stay.arrival.eventDate ?? 'Start date unknown'} → {stay.departure?.eventDate ?? 'Ongoing'} · <span className="font-semibold text-primary tabular-nums">{stay.days === null ? 'Unknown days' : `${stay.days} Project Days`}</span></p>
      <p>Arrival: {stay.arrival.odometerKm} km · Assigned By: {stay.arrival.assignedBy.name}</p>
      {stay.departure && <p>Departure: {stay.departure.odometerKm} km · Assigned By: {stay.departure.assignedBy.name}</p>}
    </div>)}
    {history.totals.filter((t) => projectId === undefined || t.projectId === projectId).map((t) => <p key={t.projectId} className="rounded-md bg-accent px-3 py-2 font-medium text-accent-foreground tabular-nums">{t.projectName} total: {t.knownDays} known Project Days{t.incomplete ? ' · Incomplete' : ''}</p>)}
    {onCorrect && history.movements.map((m) => <p key={m.id} className="text-sm">{m.eventDate ?? 'Start date unknown'} · Order {m.eventOrder} <Button variant="outline" onClick={() => onCorrect(m)}>Correct movement</Button></p>)}
    <details><summary>Original records and corrections</summary>
      {history.originalMovements.map((m) => <p key={m.id}>Original #{m.id}: {m.eventDate ?? 'Start date unknown'} · Order {m.eventOrder} · {m.odometerKm} km · {m.assignedBy.name} · Entry actor: {m.entryActor} · Entry Time: {m.entryTime} · {m.reason}</p>)}
      {history.corrections.map((c) => <p key={c.id}>Correction of #{c.movementId}: {c.reason} · {c.replacement === null ? 'Voided' : `${c.replacement.eventDate ?? 'Start date unknown'} · Order ${c.replacement.eventOrder} · ${c.replacement.odometerKm} km`} · Entry actor: {c.entryActor} · Entry Time: {c.entryTime}</p>)}
    </details>
    <details><summary>Readings and entry history</summary>{history.movements.map((m) => <p key={m.id} className="text-sm">
      {m.eventDate ?? 'Start date unknown'} · Event order {m.eventOrder} · {m.odometerKm} km · Assigned By: {m.assignedBy.name} · Entry actor: {m.entryActor} · Entry Time: {m.entryTime}{m.reason && ` · Reason: ${m.reason}`}
    </p>)}</details>
  </section>
}

export function VehicleStays({ id, onSaved }: { id: number; onSaved?: () => void }): React.JSX.Element {
  const [history, setHistory] = useState<VehicleHistory | null>(null)
  const [projects, setProjects] = useState<Project[]>([])
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState<VehicleMoveInput | null>(null)
  const [users, setUsers] = useState<AppUser[]>([])
  const [correcting, setCorrecting] = useState<VehicleMovement | null>(null)
  const [correctionReason, setCorrectionReason] = useState('')
  const [voiding, setVoiding] = useState(false)
  const [saving, setSaving] = useState(false)
  const generation = useRef(0)
  async function load(): Promise<void> {
    const version = ++generation.current
    setError(null)
    try {
      const [saved, sites] = await Promise.all([window.api.vehicles.history(id), window.api.projects.list()])
      if (version !== generation.current) return
      setHistory(saved); setProjects(sites)
    } catch (e) { if (version === generation.current) setError(operationErrorMessage(e)) }
  }
  useEffect(() => { void load(); return () => { generation.current++ } }, [id])
  function open(movement?: VehicleMovement): void {
    if (!history) return
    setError(null)
    setCorrecting(movement ?? null); setCorrectionReason(''); setVoiding(false)
    void window.api.users.list('').then(setUsers).catch(() => setUsers([]))
    if (movement) {
      setForm({ ...movement, requestId: crypto.randomUUID(), expectedRevision: history.revision }); return
    }
    setForm({ requestId: crypto.randomUUID(), expectedRevision: history.revision, fromProjectId: history.currentProjectId,
      toProjectId: null, eventDate: history.today, eventOrder: 1, odometerKm: '', assignedBy: { kind: 'name', name: '' }, reason: '' })
  }
  async function save(): Promise<void> {
    if (!form) return
    const version = ++generation.current
    setSaving(true); setError(null)
    try {
      const saved = correcting ? await window.api.vehicles.correct(id, { requestId: form.requestId, expectedRevision: form.expectedRevision,
        movementId: correcting.id, replacement: voiding ? null : form, reason: correctionReason }) : await window.api.vehicles.move(id, form)
      if (version === generation.current) { setHistory(saved); setForm(null); onSaved?.() }
    }
    catch (e) { if (version === generation.current) setError(operationErrorMessage(e)) }
    finally { if (version === generation.current) setSaving(false) }
  }
  return <div className="space-y-3">
    {!form && error && <div><p role="alert">{error}</p></div>}
    {!form && <Button variant="outline" onClick={load}>Refresh vehicle history</Button>}
    {history && <><p>Current project: {history.currentProjectName ?? 'Available'}</p>
      <Button onClick={() => open()}>{history.currentProjectId === null ? 'Assign to project' : 'Transfer or return'}</Button>
      <StayHistory history={history} onCorrect={open} /></>}
    <Sheet open={form !== null} onOpenChange={(open) => !open && !saving && setForm(null)}><SheetContent>
      <SheetHeader><SheetTitle>{correcting ? 'Audited correction' : 'Vehicle movement'}</SheetTitle></SheetHeader>
      <SheetBody className="space-y-3">{error && <p role="alert">{error}</p>}{form && <>
        <Label htmlFor="move-project">Destination project</Label>
        <select disabled={!!correcting} id="move-project" className="w-full border p-2" value={form.toProjectId ?? ''} onChange={(e) => setForm({ ...form, toProjectId: e.target.value ? Number(e.target.value) : null })}>
          <option value="">Available (return)</option>{projects.filter((p) => p.status === 'active' && (correcting || p.id !== history?.currentProjectId)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        {(history?.revision === 0 || correcting?.eventDate === null) && <label className="block"><input type="checkbox" checked={form.eventDate === null} onChange={(e) => setForm({ ...form, eventDate: e.target.checked ? null : history!.today })} /> Start date unknown (legacy)</label>}
        <Label htmlFor="move-date">Event date</Label><Input id="move-date" type="date" value={form.eventDate ?? ''} onChange={(e) => setForm({ ...form, eventDate: e.target.value })} />
        <Label htmlFor="move-order">Event order</Label><Input id="move-order" type="number" min="1" value={form.eventOrder} onChange={(e) => setForm({ ...form, eventOrder: Number(e.target.value) })} />
        <Label htmlFor="move-km">Displayed odometer (km)</Label><Input id="move-km" value={form.odometerKm} onChange={(e) => setForm({ ...form, odometerKm: e.target.value })} />
        <Label htmlFor="move-person-kind">Assigned By</Label><select id="move-person-kind" value={form.assignedBy.kind} onChange={(e) => setForm({ ...form, assignedBy: e.target.value === 'name' ? { kind: 'name', name: '' } : { kind: 'account', accountId: '', name: '' } })}>
          <option value="name">Enter a name</option><option value="account">Existing staff account</option>
        </select>
        {form.assignedBy.kind === 'account' && <><Label htmlFor="move-account">Assigned by account</Label><select id="move-account" value={form.assignedBy.accountId} onChange={(e) => { const u = users.find((u) => u.id === e.target.value); if (u) setForm({ ...form, assignedBy: { kind: 'account', accountId: u.id, name: u.email } }) }}><option value="">Choose staff account</option>{users.filter((u) => !u.disabled).map((u) => <option key={u.id} value={u.id}>{u.email}</option>)}</select></>}
        {form.assignedBy.kind === 'name' && <><Label htmlFor="move-name">Assigned by name</Label><Input id="move-name" value={form.assignedBy.name} onChange={(e) => setForm({ ...form, assignedBy: { kind: 'name', name: e.target.value } })} /></>}
        <Label htmlFor="move-reason">Reason (required for a lower reading)</Label><Input id="move-reason" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
        {correcting && <><Label htmlFor="correction-reason">Correction reason</Label><Input id="correction-reason" value={correctionReason} onChange={(e) => setCorrectionReason(e.target.value)} /><label className="block"><input type="checkbox" checked={voiding} onChange={(e) => setVoiding(e.target.checked)} /> Void this movement (preserve original in audit history)</label></>}
      </>}</SheetBody><SheetFooter><Button variant="outline" disabled={saving} onClick={() => setForm(null)}>Cancel</Button><Button disabled={saving} onClick={save}>{correcting ? 'Save correction' : 'Save movement'}</Button></SheetFooter>
    </SheetContent></Sheet>
  </div>
}

export function ProjectVehicles({ id }: { id: number }): React.JSX.Element {
  const [rows, setRows] = useState<VehicleHistory[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<VehicleHistory['vehicle'] | null>(null)
  const [contextRefresh, setContextRefresh] = useState(0)
  const generation = useRef(0)
  async function load(): Promise<void> {
    const version = ++generation.current
    setError(null)
    try {
      const saved = await window.api.vehicles.byProject(id)
      if (version !== generation.current) return
      setRows(saved); setContextRefresh(n => n + 1)
    } catch (e) { if (version === generation.current) setError(operationErrorMessage(e)) }
  }
  useEffect(() => { void load(); return () => { generation.current++ } }, [id])
  return <section aria-label="Project vehicles" className="space-y-4 border p-4"><h3>Project vehicles</h3><Button variant="outline" onClick={load}>Refresh project vehicles</Button>
    {error ? <><p role="alert">{error}</p><Button onClick={load}>Retry project vehicles</Button></> : rows === null ? <p>Loading vehicles…</p> : <>
      <h4>Currently assigned vehicles</h4>{rows.filter((h) => h.currentProjectId === id).map((h) => <p key={h.vehicle.id}>{h.vehicle.registrationNumber}</p>)}
      {!rows.some((h) => h.currentProjectId === id) && <p>No vehicles currently assigned.</p>}
      {rows.map((h) => <div key={h.vehicle.id}><h4>{h.vehicle.registrationNumber}</h4><StayHistory history={h} projectId={id} /><Button variant="outline" onClick={() => setSelected(h.vehicle)}>Bill context for {h.vehicle.registrationNumber}</Button></div>)}
      {selected && <div><h4>Bill context · {selected.registrationNumber}</h4><HistoricalBillContext key={selected.id} vehicleId={selected.id} projectId={id} refresh={contextRefresh} /></div>}
    </>}
  </section>
}
