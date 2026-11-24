import { useEffect, useId, useState } from 'react'
import type { AppUser, ItemUnitWithDetails, UnitAssignmentInput, UnitMovementBatchInput } from '@shared/ipc'
import { Input } from './ui/input'
import { Label } from './ui/label'

export type UnitMovementDetails = Omit<UnitAssignmentInput, 'expectedRevision' | 'fromProjectId'>
export function newUnitMovement(): UnitMovementDetails {
  return { requestId: crypto.randomUUID(), eventDate: '', eventOrder: 1, assignedBy: { kind: 'name', name: '' }, reason: '' }
}
export function movementForUnit(details: UnitMovementDetails, unit?: ItemUnitWithDetails): UnitAssignmentInput {
  return { ...details, expectedRevision: unit?.movementRevision ?? 0, fromProjectId: unit?.assignedProjectId ?? null }
}
export function movementForUnits(details: UnitMovementDetails, units: ItemUnitWithDetails[]): UnitMovementBatchInput {
  return { ...details, sources: units.map((unit) => ({ unitId: unit.id, expectedRevision: unit.movementRevision, fromProjectId: unit.assignedProjectId })) }
}

export function UnitMovementFields({ value, onChange, hideDate = false, compact = false }: { value: UnitMovementDetails; onChange: (value: UnitMovementDetails) => void; hideDate?: boolean; compact?: boolean }): React.JSX.Element {
  const id = useId()
  const [accounts, setAccounts] = useState<AppUser[]>([])
  const [accountError, setAccountError] = useState(false)
  useEffect(() => {
    if (value.assignedBy.kind !== 'account') return
    let current = true
    setAccountError(false)
    void window.api.users.list('').then((users) => { if (current) setAccounts(users) }).catch(() => { if (current) setAccountError(true) })
    return () => { current = false }
  }, [value.assignedBy.kind])
  return <fieldset className="min-w-0 shrink-0 rounded border p-3">
    <legend className="px-1 font-medium">Actual movement</legend>
    <div className={compact ? 'grid gap-3 sm:grid-cols-2' : 'grid gap-2'}>
    {!hideDate && <div className="space-y-1"><Label htmlFor={`${id}-date`}>Event date</Label><Input id={`${id}-date`} type="date" value={value.eventDate} onChange={(e) => onChange({ ...value, eventDate: e.target.value })} /></div>}
    <div className="space-y-1"><Label htmlFor={`${id}-order`}>Event order</Label><Input id={`${id}-order`} type="number" min="1" value={value.eventOrder} onChange={(e) => onChange({ ...value, eventOrder: Number(e.target.value) })} /></div>
    <div className="space-y-1"><Label htmlFor={`${id}-person`}>Assigned By</Label><select id={`${id}-person`} className="block h-8 w-full" value={value.assignedBy.kind} onChange={(e) => onChange({ ...value, assignedBy: e.target.value === 'account' ? { kind: 'account', accountId: '', name: '' } : { kind: 'name', name: '' } })}>
      <option value="name">Enter a name</option><option value="account">Existing staff account</option>
    </select></div>
    <div className="space-y-1">{value.assignedBy.kind === 'name' ? <><Label htmlFor={`${id}-name`}>Assigned by name</Label><Input id={`${id}-name`} value={value.assignedBy.name} onChange={(e) => onChange({ ...value, assignedBy: { kind: 'name', name: e.target.value } })} /></> : <>
      <Label htmlFor={`${id}-account`}>Assigned by account</Label><select id={`${id}-account`} className="block h-8 w-full" value={value.assignedBy.accountId} onChange={(e) => { const user = accounts.find((u) => u.id === e.target.value); if (user) onChange({ ...value, assignedBy: { kind: 'account', accountId: user.id, name: user.email } }) }}>
        <option value="">Choose staff account</option>{accounts.filter((u) => !u.disabled).map((u) => <option key={u.id} value={u.id}>{u.email}</option>)}
      </select>{accountError && <p role="alert">Could not load staff accounts. Choose Enter a name or reopen to retry.</p>}
    </>}</div>
    <div className="col-span-full space-y-1"><Label htmlFor={`${id}-reason`}>Movement notes</Label><Input id={`${id}-reason`} value={value.reason} onChange={(e) => onChange({ ...value, reason: e.target.value })} /></div>
    </div>
  </fieldset>
}
