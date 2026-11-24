import { UnitMovementFields, newUnitMovement, movementForUnit, movementForUnits } from '@/components/UnitMovementFields'
import { UnitStays } from '@/components/UnitStays'
import { useEffect, useRef, useState } from 'react'
import { operationErrorMessage } from '@/lib/errors'
import { toast } from 'sonner'
import { ArrowRightLeft, Boxes, Pencil, Plus, Trash2, Search } from 'lucide-react'
import type {
  Item,
  ItemUnitFilter,
  ItemUnitInput,
  ItemUnitWithDetails,
  Project,
  UnitStatus
} from '@shared/ipc'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle
} from '@/components/ui/sheet'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PhotoGalleryField } from '@/components/PhotoGalleryField'
import { PhotoGalleryThumbnail } from '@/components/PhotoGalleryThumbnail'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

const UNASSIGNED = '__unassigned__'
const ALL = '__all__'

// Muted, pill-shaped status colors — bright/filled badges read as buttons in
// a dense table.
const STATUS_PILL: Record<UnitStatus, string> = {
  Available: 'bg-success-surface text-success',
  'In Use': 'bg-secondary text-foreground',
  'Retired-Damaged': 'bg-destructive-surface text-destructive'
}

interface FormState {
  itemId: string
  serialId: string
  assignedProjectId: string
  auditDate: string
  remarks: string
  // Status is no longer a free-form choice: a unit is In Use when it's on a
  // project and Available when it isn't. "Retired-Damaged" is the one manual
  // override, so the form carries it as a boolean and derives the rest.
  retired: boolean
  // The unit's full photo gallery, cover (shown everywhere else) first.
  photoRefs: string[]
}

// Single source of truth for a unit's status given the form's assignment +
// retired flag — so the persisted status can never contradict the assignment.
function deriveStatus(assignedProjectId: string, retired: boolean): UnitStatus {
  if (retired) return 'Retired-Damaged'
  return assignedProjectId !== UNASSIGNED ? 'In Use' : 'Available'
}

function emptyForm(defaultItemId?: number): FormState {
  return {
    itemId: defaultItemId ? String(defaultItemId) : '',
    serialId: '',
    assignedProjectId: UNASSIGNED,
    auditDate: '',
    remarks: '',
    retired: false,
    photoRefs: []
  }
}

function toInput(form: FormState): ItemUnitInput | null {
  const itemId = Number(form.itemId)
  if (!itemId) return null
  return {
    itemId,
    serialId: form.serialId.trim() || null,
    assignedProjectId: form.assignedProjectId === UNASSIGNED ? null : Number(form.assignedProjectId),
    auditDate: form.auditDate.trim() || null,
    remarks: form.remarks.trim() || null,
    status: deriveStatus(form.assignedProjectId, form.retired),
    // Cover mirrors the first gallery photo; photoRefs carries the whole set.
    photoEvidenceRef: form.photoRefs[0] ?? null,
    photoRefs: form.photoRefs
  }
}

export function ItemUnitsPage({
  projectSeed
}: {
  // Set by the sidebar's "Projects" shortcuts (see App.tsx) to pre-apply a
  // project filter when navigating here. The nonce makes repeat clicks on
  // the same project re-apply the filter even if the user changed it since.
  projectSeed?: { projectId: number; nonce: number } | null
} = {}): React.JSX.Element {
  const [movement, setMovement] = useState(newUnitMovement)
  const [historyUnit, setHistoryUnit] = useState<number | null>(null)
  const [units, setUnits] = useState<ItemUnitWithDetails[] | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [error, setError] = useState<string | null>(null)
  const [pendingLoads, setPendingLoads] = useState(0)
  const latestLoad = useRef(0)
  const currentFilter = useRef<ItemUnitFilter>({})
  const [dialogUnit, setDialogUnit] = useState<ItemUnitWithDetails | 'new' | null>(null)
  const [form, setForm] = useState<FormState>(emptyForm())
  const [saving, setSaving] = useState(false)
  const [transferUnit, setTransferUnit] = useState<ItemUnitWithDetails | null>(null)
  const [transferProjectId, setTransferProjectId] = useState(UNASSIGNED)
  const [transferNotes, setTransferNotes] = useState('')
  const [transferring, setTransferring] = useState(false)

  // Filters — match the per-item / per-project drill-down the dashboard rollup implies.
  const [itemFilter, setItemFilter] = useState(ALL)
  const [projectFilter, setProjectFilter] = useState(ALL)
  const [statusFilter, setStatusFilter] = useState<UnitStatus | typeof ALL>(ALL)
  const [serialSearch, setSerialSearch] = useState('')

  async function reload(): Promise<void> {
    const request = ++latestLoad.current
    setPendingLoads((count) => count + 1)
    try {
      const filter = currentFilter.current
      const [unitRows, itemRows, projectRows] = await Promise.all([
        window.api.itemUnits.list(filter),
        window.api.items.list(),
        window.api.projects.list()
      ])
      if (request !== latestLoad.current) return
      setUnits(unitRows)
      setItems(itemRows)
      setProjects(projectRows)
      setError(null)
    } catch (err) {
      if (request === latestLoad.current) setError(operationErrorMessage(err))
    } finally {
      setPendingLoads((count) => count - 1)
    }
  }

  useEffect(() => {
    const filter: ItemUnitFilter = {}
    if (itemFilter !== ALL) filter.itemId = Number(itemFilter)
    if (projectFilter !== ALL) filter.projectId = projectFilter === UNASSIGNED ? null : Number(projectFilter)
    if (statusFilter !== ALL) filter.status = statusFilter
    if (serialSearch.trim()) filter.serialSearch = serialSearch
    currentFilter.current = filter
    reload()
    return () => { latestLoad.current += 1 }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemFilter, projectFilter, statusFilter, serialSearch])

  useEffect(() => {
    if (projectSeed) setProjectFilter(String(projectSeed.projectId))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectSeed?.nonce])

  function openCreate(): void {
    setMovement(newUnitMovement())
    setError(null)
    const defaultItemId = itemFilter !== ALL ? Number(itemFilter) : undefined
    setForm(emptyForm(defaultItemId))
    setDialogUnit('new')
  }

  function openEdit(unit: ItemUnitWithDetails): void {
    setMovement(newUnitMovement())
    setError(null)
    setForm({
      itemId: String(unit.itemId),
      serialId: unit.serialId ?? '',
      assignedProjectId: unit.assignedProjectId === null ? UNASSIGNED : String(unit.assignedProjectId),
      auditDate: unit.auditDate ?? '',
      remarks: unit.remarks ?? '',
      retired: unit.status === 'Retired-Damaged',
      // Prefer the stored gallery; fall back to the lone cover for legacy units
      // created before galleries existed so they load (and become a gallery on
      // the next save).
      photoRefs: unit.photoRefs.length > 0 ? unit.photoRefs : unit.photoEvidenceRef ? [unit.photoEvidenceRef] : []
    })
    setDialogUnit(unit)
  }

  async function handleSave(): Promise<void> {
    const input = toInput(form)
    if (!input) return
    const previous = dialogUnit && dialogUnit !== 'new' ? dialogUnit : undefined
    const target = input.status === 'Retired-Damaged' ? null : input.assignedProjectId
    if (target !== (previous?.assignedProjectId ?? null)) input.movement = movementForUnit(movement, previous)
    latestLoad.current += 1
    setSaving(true)
    setError(null)
    try {
      if (dialogUnit === 'new') {
        const created = await window.api.itemUnits.create(input)
        toast.success('Unit added', { description: `${created.itemName}${created.serialId ? ` · ${created.serialId}` : ''}` })
      } else if (dialogUnit) {
        const updated = await window.api.itemUnits.update(dialogUnit.id, input)
        toast.success('Unit updated', { description: `${updated.itemName}${updated.serialId ? ` · ${updated.serialId}` : ''}` })
      }
      await reload()
      setDialogUnit(null)
    } catch (err) {
      setError(operationErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(unit: ItemUnitWithDetails): Promise<void> {
    const label = unit.serialId ?? `unit #${unit.id}`
    if (!confirm(`Delete ${label} (${unit.itemName})? Recorded project stays remain available. Return assigned equipment before removing it.`)) return
    setError(null)
    try {
      await window.api.itemUnits.delete(unit.id)
      toast.success('Unit deleted', { description: `${unit.itemName}${unit.serialId ? ` · ${unit.serialId}` : ''}` })
      await reload()
    } catch (err) {
      setError(operationErrorMessage(err))
    }
  }

  function openTransfer(unit: ItemUnitWithDetails): void {
    setMovement(newUnitMovement())
    setError(null)
    setTransferUnit(unit)
    setTransferProjectId(UNASSIGNED)
    setTransferNotes('')
  }

  async function handleTransfer(): Promise<void> {
    if (!transferUnit) return
    const toProjectId = transferProjectId === UNASSIGNED ? null : Number(transferProjectId)
    latestLoad.current += 1
    setTransferring(true)
    setError(null)
    try {
      // Atomic: assignment + status (derived from the destination) + transfer-log
      // row commit together in the trusted service.
      await window.api.itemUnits.move({
        unitIds: [transferUnit.id],
        toProjectId,
        date: movement.eventDate,
        movement: movementForUnits(movement, [transferUnit]),
        transferredBy: null,
        authorizedBy: null,
        notes: transferNotes.trim() || null
      })
      const destName = toProjectId
        ? projects.find((p) => p.id === toProjectId)?.name ?? 'another project'
        : 'Available'
      toast.success(`Transferred to ${destName}`, {
        description: `${transferUnit.itemName}${transferUnit.serialId ? ` · ${transferUnit.serialId}` : ''}`
      })
      await reload()
      setTransferUnit(null)
    } catch (err) {
      setError(operationErrorMessage(err))
    } finally {
      setTransferring(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-base font-semibold text-foreground">Item units</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Individually tracked physical units — the source of truth for "how many of X are at
            project Y".
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus size={16} strokeWidth={1.5} /> Add unit
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select value={itemFilter} onValueChange={setItemFilter}>
          <SelectTrigger aria-label="Filter by item" className="w-56 max-w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All items</SelectItem>
            {items.map((item) => (
              <SelectItem key={item.id} value={String(item.id)}>
                {item.category} — {item.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={projectFilter} onValueChange={setProjectFilter}>
          <SelectTrigger aria-label="Filter by project" className="w-56 max-w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All projects</SelectItem>
            <SelectItem value={UNASSIGNED}>Unassigned (Available)</SelectItem>
            {projects
              .filter((p) => p.status === 'active')
              .map((project) => (
                <SelectItem key={project.id} value={String(project.id)}>
                  {project.name}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as UnitStatus | typeof ALL)}>
          <SelectTrigger aria-label="Filter by status" className="w-40 max-w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All statuses</SelectItem>
            <SelectItem value="In Use">In Use</SelectItem>
            <SelectItem value="Available">Available</SelectItem>
            <SelectItem value="Retired-Damaged">Retired / Damaged</SelectItem>
          </SelectContent>
        </Select>
        <div className="relative w-56">
          <Search
            size={14}
            strokeWidth={1.5}
            className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            aria-label="Search by serial ID"
            placeholder="Search by serial ID"
            value={serialSearch}
            onChange={(e) => setSerialSearch(e.target.value)}
            className="h-7 pl-7 text-[13px]"
          />
        </div>
      </div>

      {pendingLoads > 0 && <p role="status" className="text-xs text-muted-foreground">Updating units…</p>}
      {error && dialogUnit === null && transferUnit === null && <p role="alert" className="text-destructive text-sm">{error}</p>}

      <div className="overflow-x-auto rounded-md border">
        <table aria-label="Item units" aria-busy={pendingLoads > 0} className="w-full border-collapse text-sm">
          <thead className="bg-secondary">
            <tr className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              <th className="w-16 px-3 py-2 text-left">Photo</th>
              <th className="px-3 py-2 text-left">Item</th>
              <th className="px-3 py-2 text-left">Serial / ID</th>
              <th className="px-3 py-2 text-left">Project</th>
              <th className="px-3 py-2 text-left">Status</th>
              <th className="px-3 py-2 text-left">Audit date</th>
              <th className="px-3 py-2 text-left">Remarks</th>
              <th className="w-28 px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {units?.map((unit, idx) => (
              <tr
                key={unit.id}
                className={`group h-9 border-t border-border transition-colors duration-150 hover:bg-accent ${
                  idx % 2 === 0 ? 'bg-background' : 'bg-secondary/50'
                }`}
              >
                <td className="px-3 py-1.5">
                  <PhotoGalleryThumbnail
                    references={
                      unit.photoRefs.length > 0
                        ? unit.photoRefs
                        : unit.photoEvidenceRef
                          ? [unit.photoEvidenceRef]
                          : []
                    }
                    label={unit.serialId ?? `${unit.itemName} (unit #${unit.id})`}
                  />
                </td>
                <td className="px-3 py-2 text-muted-foreground">
                  {unit.itemCategory} — <span className="text-foreground">{unit.itemName}</span>
                </td>
                <td className="px-3 py-2 font-medium text-foreground">{unit.serialId ?? '—'}</td>
                <td className="px-3 py-2 text-muted-foreground">
                  {unit.status === 'Retired-Damaged' ? (
                    unit.retiredFromProjectName ? (
                      <span className="text-red-600">Retired from {unit.retiredFromProjectName}</span>
                    ) : (
                      <span className="text-muted-foreground">Retired</span>
                    )
                  ) : (
                    unit.projectName ?? <span className="text-muted-foreground">Available</span>
                  )}
                </td>
                <td className="px-3 py-2">
                  <span
                    className={`inline-block rounded-sm px-1.5 py-0.5 text-[11px] font-medium ${STATUS_PILL[unit.status]}`}
                  >
                    {unit.status}
                  </span>
                </td>
                <td className="px-3 py-2 text-muted-foreground">{unit.auditDate ?? '—'}</td>
                <td className="max-w-xs truncate px-3 py-2 text-muted-foreground" title={unit.remarks ?? undefined}>
                  {unit.remarks ?? '—'}
                </td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-0.5">
                    <Button variant="ghost" onClick={() => setHistoryUnit(unit.id)}>Project stays</Button>
                    <Button variant="ghost" size="icon" title="Transfer to…" onClick={() => openTransfer(unit)}>
                      <ArrowRightLeft size={14} strokeWidth={1.5} />
                    </Button>
                    <Button variant="ghost" size="icon" title="Edit" onClick={() => openEdit(unit)}>
                      <Pencil size={14} strokeWidth={1.5} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground hover:text-red-600"
                      title="Delete"
                      onClick={() => handleDelete(unit)}
                    >
                      <Trash2 size={14} strokeWidth={1.5} />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
            {units?.length === 0 && pendingLoads === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-12 text-center">
                  <Boxes size={40} strokeWidth={1.5} className="mx-auto mb-2 text-muted-foreground" />
                  <p className="text-sm font-medium text-foreground">No units match these filters</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Adjust the filters above, or add a new unit.
                  </p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Sheet open={historyUnit !== null} onOpenChange={(open) => !open && setHistoryUnit(null)}>
        <SheetContent><SheetHeader><SheetTitle>Unit project history</SheetTitle><SheetDescription>Dated stays and the people who recorded them.</SheetDescription></SheetHeader>
          <SheetBody>{historyUnit !== null && <UnitStays id={historyUnit} />}</SheetBody>
          <SheetFooter><Button onClick={() => setHistoryUnit(null)}>Close unit history</Button></SheetFooter>
        </SheetContent>
      </Sheet>
      <Sheet open={dialogUnit !== null} onOpenChange={(open) => !open && setDialogUnit(null)}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{dialogUnit === 'new' ? 'Add item unit' : 'Edit item unit'}</SheetTitle>
            <SheetDescription>
              Choose an item type for this physical unit. Add a serial ID when one is available.
            </SheetDescription>
          </SheetHeader>

          <SheetBody className="flex flex-col gap-3">
            {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
            <div className="flex flex-col gap-1">
              <Label htmlFor="unit-item">Item</Label>
              <Select required value={form.itemId} onValueChange={(v) => setForm((f) => ({ ...f, itemId: v }))}>
                <SelectTrigger id="unit-item">
                  <SelectValue placeholder="Choose an item type" />
                </SelectTrigger>
                <SelectContent>
                  {items.map((item) => (
                    <SelectItem key={item.id} value={String(item.id)}>
                      {item.category} — {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="unit-serial">Serial / unique ID</Label>
              <Input
                id="unit-serial"
                value={form.serialId}
                onChange={(e) => setForm((f) => ({ ...f, serialId: e.target.value }))}
                placeholder="Leave blank for quantity-only items"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label>Assigned project</Label>
              <Select
                value={form.assignedProjectId}
                onValueChange={(v) => setForm((f) => ({ ...f, assignedProjectId: v }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={UNASSIGNED}>Unassigned (Available)</SelectItem>
                  {projects
                    .filter((p) => p.status === 'active')
                    .map((project) => (
                      <SelectItem key={project.id} value={String(project.id)}>
                        {project.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            {((form.retired ? null : form.assignedProjectId === UNASSIGNED ? null : Number(form.assignedProjectId)) !== (dialogUnit && dialogUnit !== 'new' ? dialogUnit.assignedProjectId : null)) && <UnitMovementFields value={movement} onChange={setMovement} />}
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <Label>Status</Label>
                {/* Derived from the assignment, not free-form, so it can't
                    contradict the project. Retiring is the one manual override. */}
                <div className="flex h-9 items-center gap-2.5">
                  <span
                    className={`inline-block rounded-sm px-1.5 py-0.5 text-[11px] font-medium ${
                      STATUS_PILL[deriveStatus(form.assignedProjectId, form.retired)]
                    }`}
                  >
                    {deriveStatus(form.assignedProjectId, form.retired)}
                  </span>
                  <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={form.retired}
                      onChange={(e) => setForm((f) => ({ ...f, retired: e.target.checked }))}
                    />
                    Retired / Damaged
                  </label>
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="unit-audit-date">Audit date</Label>
                <Input
                  id="unit-audit-date"
                  type="date"
                  value={form.auditDate}
                  onChange={(e) => setForm((f) => ({ ...f, auditDate: e.target.value }))}
                />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <Label>Photo evidence</Label>
              <PhotoGalleryField
                refs={form.photoRefs}
                onChange={(refs) => setForm((f) => ({ ...f, photoRefs: refs }))}
                label={form.serialId.trim() || 'Photo evidence'}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="unit-remarks">Remarks</Label>
              <Input
                id="unit-remarks"
                value={form.remarks}
                onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))}
              />
            </div>
          </SheetBody>

          <SheetFooter>
            <Button variant="outline" onClick={() => setDialogUnit(null)}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={saving || !form.itemId}>
              {saving ? 'Saving…' : dialogUnit === 'new' ? 'Create' : 'Save changes'}
            </Button>
            <span role="status" className="sr-only">{saving ? 'Saving item unit' : ''}</span>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Sheet open={transferUnit !== null} onOpenChange={(open) => !open && setTransferUnit(null)}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Transfer to…</SheetTitle>
            <SheetDescription>
              {transferUnit
                ? `${transferUnit.serialId ?? `Unit #${transferUnit.id}`} (${transferUnit.itemName}) — currently ${
                    transferUnit.projectName ?? 'Available'
                  }`
                : ''}
            </SheetDescription>
          </SheetHeader>

          <SheetBody className="flex flex-col gap-3">
            {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
            <div className="flex flex-col gap-1">
              <Label>Destination project</Label>
              <Select value={transferProjectId} onValueChange={setTransferProjectId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={UNASSIGNED}>Available (unassigned)</SelectItem>
                  {projects
                    .filter((project) => project.status === 'active')
                    .map((project) => (
                      <SelectItem key={project.id} value={String(project.id)}>
                        {project.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <UnitMovementFields value={movement} onChange={setMovement} />
              <Label htmlFor="transfer-notes">Notes</Label>
              <Input
                id="transfer-notes"
                value={transferNotes}
                onChange={(e) => setTransferNotes(e.target.value)}
                placeholder="Optional notes for the transfer log"
              />
            </div>
          </SheetBody>

          <SheetFooter>
            <Button variant="outline" onClick={() => setTransferUnit(null)}>
              Cancel
            </Button>
            <Button onClick={handleTransfer} disabled={transferring}>
              Transfer
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  )
}
