import { useEffect, useRef, useState } from 'react'
import type { UnitHistory, UnitMovement } from '@shared/ipc'
import { operationErrorMessage } from '@/lib/errors'
import { UnitMovementFields, newUnitMovement, type UnitMovementDetails } from './UnitMovementFields'
import { Input } from './ui/input'
import { Label } from './ui/label'
import { Button } from './ui/button'

function Stays({ history, projectId, onCorrect, correctionDisabled = false }: { history: UnitHistory; projectId?: number; onCorrect?: (movement: UnitMovement) => void; correctionDisabled?: boolean }): React.JSX.Element {
  return <div className="space-y-3">
    <p>{history.unit.itemName}{history.unit.serialId ? ` · ${history.unit.serialId}` : ' · Quantity-only unit'}</p>
    {history.earlierHistoryUnknown && <p>Earlier movement history is incomplete. Start dates and people are shown only where known.</p>}
    {history.unit.removedFromInventory && <p>Removed from inventory · historical stays retained</p>}
    <p>Today: {history.today} (Europe/Stockholm)</p>
    {history.stays.filter((s) => projectId === undefined || s.projectId === projectId).map((stay) => <div key={stay.arrival.id} className="border-t pt-2 text-sm">
      <strong>{stay.projectName}</strong>
      <p>{stay.arrival.eventDate ?? 'Start date unknown'} → {stay.departure?.eventDate ?? 'Ongoing'} · {stay.days === null ? 'Unknown days' : `${stay.days} Project Days`}</p>
      <p>Arrival event order: {stay.arrival.eventOrder} · Assigned By: {(stay.arrival.assignedBy?.name ?? 'Unknown responsible person')}</p>
      <p>Entry actor: {stay.arrival.entryActor ?? 'Unknown entry actor'} · Entry time: {stay.arrival.entryTime ?? 'Unknown entry time'}</p>
      {stay.departure && <><p>Departure event order: {stay.departure.eventOrder} · Assigned By: {(stay.departure.assignedBy?.name ?? 'Unknown responsible person')}</p><p>Entry actor: {stay.departure.entryActor} · Entry time: {stay.departure.entryTime}</p></>}
    </div>)}
    {history.totals.filter((t) => projectId === undefined || t.projectId === projectId).map((t) => <p key={t.projectId}>{t.projectName} total: {t.knownDays} known Project Days{t.incomplete ? ' · Incomplete' : ''}</p>)}
    {history.stays.length === 0 && <p>No project stays yet.</p>}
    {onCorrect && history.movements.map((m) => <p key={m.id}>{m.eventDate ?? 'Start date unknown'} · Event order {m.eventOrder} <Button variant="outline" disabled={correctionDisabled} onClick={() => onCorrect(m)}>Correct movement</Button></p>)}
    <details><summary>Original records and corrections</summary>
      {history.originalMovements.map((m) => <p key={m.id}>Original: {m.eventDate ?? 'Start date unknown'} · Order {m.eventOrder} · Assigned By: {m.assignedBy?.name ?? 'Unknown responsible person'} · Entry actor: {m.entryActor ?? 'Unknown entry actor'} · Entry time: {m.entryTime ?? 'Unknown entry time'}</p>)}
      {history.corrections.map((c) => <p key={c.id}>Correction of #{c.movementId}: {c.reason} · {c.replacement?.eventDate ?? 'Voided'} · Entry actor: {c.entryActor} · Entry time: {c.entryTime}</p>)}
    </details>
  </div>
}

export function UnitStays({ id }: { id: number }): React.JSX.Element {
  const [history, setHistory] = useState<UnitHistory | null>(null)
  const [correcting, setCorrecting] = useState<UnitMovement | null>(null)
  const [draft, setDraft] = useState<UnitMovementDetails>(newUnitMovement)
  const [reason, setReason] = useState('')
  const [voiding, setVoiding] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const generation = useRef(0)
  async function load(): Promise<void> {
    const version = ++generation.current
    setError(null)
    try { const saved = await window.api.itemUnits.history(id); if (generation.current === version) setHistory(saved) }
    catch (e) { if (generation.current === version) setError(operationErrorMessage(e)) }
  }
  useEffect(() => { setHistory(null); void load(); return () => { generation.current++ } }, [id])
  function openCorrection(movement: UnitMovement): void {
    if (saving) return
    generation.current++
    setError(null); setCorrecting(movement); setReason(''); setVoiding(false)
    setDraft({ requestId: crypto.randomUUID(), eventDate: movement.eventDate ?? '', eventOrder: movement.eventOrder, assignedBy: movement.assignedBy ?? { kind: 'name', name: '' }, reason: movement.reason })
  }
  async function saveCorrection(): Promise<void> {
    if (!history || !correcting) return
    const version = ++generation.current
    setSaving(true); setError(null)
    try {
      const { requestId, ...event } = draft
      const saved = await window.api.itemUnits.correct(id, { requestId, expectedRevision: history.revision, movementId: correcting.id, reason,
        replacement: voiding ? null : { ...event, fromProjectId: correcting.fromProjectId, toProjectId: correcting.toProjectId } })
      if (version === generation.current) { setHistory(saved); setCorrecting(null) }
    } catch (e) { if (version === generation.current) setError(operationErrorMessage(e)) }
    finally { if (version === generation.current) setSaving(false) }
  }
  return <section aria-label="Unit project stays" className="space-y-3">
    <h3>Project stays · Project Days</h3><Button variant="outline" disabled={correcting !== null || saving} onClick={load}>Refresh unit history</Button>
    {error && <p role="alert">{error}</p>}
    {history ? <Stays history={history} onCorrect={openCorrection} correctionDisabled={saving} /> : <p>Loading history…</p>}
    {correcting && <fieldset aria-label="Audited unit correction" className="space-y-3 border p-3"><legend>Audited unit correction</legend>
      <UnitMovementFields value={draft} onChange={setDraft} />
      <Label htmlFor="unit-correction-reason">Correction reason</Label><Input id="unit-correction-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
      <label className="block"><input type="checkbox" checked={voiding} onChange={(e) => setVoiding(e.target.checked)} /> Void movement (preserve original)</label>
      <Button disabled={saving} variant="outline" onClick={() => setCorrecting(null)}>Cancel correction</Button><Button disabled={saving} onClick={saveCorrection}>Save correction</Button>
    </fieldset>}
  </section>
}

export function ProjectUnitHistory({ id }: { id: number }): React.JSX.Element {
  const [rows, setRows] = useState<UnitHistory[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const generation = useRef(0)
  async function load(): Promise<void> {
    const version = ++generation.current
    setError(null)
    try { const saved = await window.api.itemUnits.byProject(id); if (generation.current === version) setRows(saved) }
    catch (e) { if (generation.current === version) setError(operationErrorMessage(e)) }
  }
  useEffect(() => { setRows(null); void load(); return () => { generation.current++ } }, [id])
  return <section aria-label="Project equipment history" className="space-y-3 border p-4">
    <h3>Project equipment history</h3><Button variant="outline" onClick={load}>Refresh equipment history</Button>
    {error ? <p role="alert">{error}</p> : rows === null ? <p>Loading history…</p> : rows.length === 0 ? <p>No equipment stays yet.</p> : rows.map((history) => <Stays key={history.unit.id} history={history} projectId={id} />)}
  </section>
}
