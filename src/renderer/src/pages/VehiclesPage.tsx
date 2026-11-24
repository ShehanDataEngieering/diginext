import { VehicleDeadlines } from '@/components/VehicleDeadlines'
import { Maintenance } from '@/components/Maintenance'
import { HistoricalBillContext } from '@/components/BillContext'
import { VehicleStays } from '@/components/VehicleStays'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, Car, Plus } from 'lucide-react'
import type { Vehicle, VehicleInput } from '@shared/ipc'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { operationErrorMessage } from '@/lib/errors'

function VehicleDetail({ id, onBack }: { id: number; onBack: () => void }): React.JSX.Element {
  const [vehicle, setVehicle] = useState<Vehicle | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [contextRefresh, setContextRefresh] = useState(0)
  useEffect(() => {
    let cancelled = false
    setVehicle(null)
    setError(null)
    window.api.vehicles.get(id).then((saved) => {
      if (!cancelled) setVehicle(saved)
    }).catch((error) => { if (!cancelled) setError(operationErrorMessage(error)) })
    return () => { cancelled = true }
  }, [id, attempt])
  return <div className="flex max-w-5xl flex-col gap-4">
    <div><Button variant="ghost" onClick={onBack}><ArrowLeft size={16} /> Back to vehicles</Button></div>
    {error ? <div className="rounded-md border p-4">
      <p role="alert" className="text-sm text-destructive">{error}</p>
      <Button variant="outline" className="mt-3" onClick={() => setAttempt((value) => value + 1)}>Retry vehicle</Button>
  </div> : !vehicle ? <p role="status" className="text-sm text-muted-foreground">Loading vehicle…</p> : <>
      <div className="flex items-center gap-3"><Car className="size-7 text-primary" /><div>
        <h2 className="text-xl font-semibold text-foreground">{vehicle.registrationNumber}</h2>
        <p className="text-sm text-muted-foreground">Vehicle details</p>
      </div></div>
      <dl className="grid gap-4 rounded-md border border-border p-4 sm:grid-cols-3">
        {[['Registration number', vehicle.registrationNumber], ['Vehicle type', vehicle.vehicleType], ['Owner', vehicle.owner]].map(([label, value]) =>
          <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm font-medium">{value}</dd></div>)}
      </dl>
      <VehicleStays id={vehicle.id} onSaved={() => setContextRefresh(n => n + 1)} />
      <Maintenance key={vehicle.id} vehicleId={vehicle.id} onSaved={() => setContextRefresh(n => n + 1)} />
      <HistoricalBillContext key={`context-${vehicle.id}`} vehicleId={vehicle.id} refresh={contextRefresh} />
      <VehicleDeadlines key={vehicle.id} vehicleId={vehicle.id} />
    </>}
  </div>
}

const emptyInput: VehicleInput = { registrationNumber: '', vehicleType: '', owner: '' }

export function VehiclesPage(): React.JSX.Element {
  const [vehicles, setVehicles] = useState<Vehicle[] | null>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<VehicleInput>(emptyInput)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const addButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (selectedId !== null) return
    let cancelled = false
    setLoadError(null)
    setVehicles(null)
    window.api.vehicles.list().then((saved) => {
      if (!cancelled) setVehicles(saved)
    }).catch((error) => { if (!cancelled) setLoadError(operationErrorMessage(error)) })
    return () => { cancelled = true }
  }, [selectedId, attempt])

  function addVehicle(): void { setForm(emptyInput); setSaveError(null); setOpen(true) }
  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (saving) return
    if (!Object.values(form).every((value) => value.trim())) {
      setSaveError('Enter a registration number, vehicle type and owner.')
      return
    }
    setSaving(true)
    setSaveError(null)
    try {
      const saved = await window.api.vehicles.create(form)
      setOpen(false)
      setSelectedId(saved.id)
    } catch (error) { setSaveError(operationErrorMessage(error)) }
    finally { setSaving(false) }
  }
  if (selectedId !== null) return <VehicleDetail id={selectedId} onBack={() => setSelectedId(null)} />
  return <div className="flex max-w-5xl flex-col gap-4">
    <div className="flex items-start justify-between gap-3"><div>
      <h2 className="text-base font-semibold text-foreground">Vehicles</h2>
      <p className="mt-0.5 text-xs text-muted-foreground">Registration, type and ownership for each vehicle.</p>
    </div><Button ref={addButton} onClick={addVehicle}><Plus size={16} /> Add vehicle</Button></div>
    {loadError ? <div className="rounded-md border p-4"><p role="alert" className="text-sm text-destructive">{loadError}</p>
      <Button variant="outline" className="mt-3" onClick={() => setAttempt((value) => value + 1)}>Retry vehicles</Button></div>
      : vehicles === null ? <p role="status" className="text-sm text-muted-foreground">Loading vehicles…</p>
      : vehicles.length === 0 ? <div className="rounded-md border border-border py-14 text-center">
        <Car className="mx-auto mb-3 size-10 text-muted-foreground" /><p className="text-sm font-medium">No vehicles yet</p>
        <p className="mt-1 text-sm text-muted-foreground">Register a vehicle to keep its details together.</p>
      </div> : <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full text-left text-sm"><thead className="bg-secondary text-xs text-muted-foreground">
          <tr><th className="px-4 py-3">Registration number</th><th className="px-4 py-3">Vehicle type</th><th className="px-4 py-3">Owner</th></tr>
        </thead><tbody>{vehicles.map((vehicle) => <tr key={vehicle.id} className="border-t border-border">
          <td className="px-4 py-3"><button type="button" onClick={() => setSelectedId(vehicle.id)} className="font-medium text-primary hover:underline">{vehicle.registrationNumber}</button></td>
          <td className="px-4 py-3">{vehicle.vehicleType}</td><td className="px-4 py-3">{vehicle.owner}</td>
        </tr>)}</tbody></table>
      </div>}
    <Sheet open={open} onOpenChange={(next) => { if (!saving) setOpen(next) }}>
      <SheetContent closeDisabled={saving} onCloseAutoFocus={(event) => {
        if (addButton.current) {
          event.preventDefault()
          addButton.current.focus()
        }
      }}>
        <SheetHeader>
          <SheetTitle>Add vehicle</SheetTitle>
          <SheetDescription>Registration number, vehicle type and owner are required.</SheetDescription>
        </SheetHeader>
        <form onSubmit={save} className="flex min-h-0 flex-1 flex-col">
          <SheetBody className="flex flex-col gap-4">
            {saveError && <p role="alert" className="rounded-md bg-destructive-surface p-3 text-sm text-destructive">{saveError}</p>}
            {([['registrationNumber', 'Registration number', 'e.g. AB 12 345'], ['vehicleType', 'Vehicle type', 'e.g. Van'], ['owner', 'Owner', 'Company or owner name']] as const).map(([field, label, placeholder]) =>
              <div key={field} className="flex flex-col gap-1">
                <Label htmlFor={`vehicle-${field}`}>{label}</Label>
                <Input
                  id={`vehicle-${field}`} value={form[field]} placeholder={placeholder} required readOnly={saving}
                  onChange={(event) => setForm((value) => ({ ...value, [field]: event.target.value }))}
                />
              </div>
            )}
          </SheetBody>
          <SheetFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Create'}</Button>
            <span role="status" className="sr-only">{saving ? 'Saving vehicle' : ''}</span>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  </div>
}
