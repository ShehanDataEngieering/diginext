import { UnitMovementFields, newUnitMovement, movementForUnits } from '@/components/UnitMovementFields'
import { ProjectUnitHistory } from '@/components/UnitStays'
import { ProjectVehicles } from '@/components/VehicleStays'
import { useEffect, useRef, useState } from 'react'
import { operationErrorMessage } from '@/lib/errors'
import { toast } from 'sonner'
import {
  Archive,
  ArrowRightLeft,
  ClipboardCheck,
  Download,
  FolderKanban,
  Images,
  PackagePlus,
  Pencil,
  Plus,
  RotateCcw,
  Upload
} from 'lucide-react'
import type { ItemUnitWithDetails, UnitMovementBatchInput, Project, ProjectInput, ImportSummary } from '@shared/ipc'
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

const UNASSIGNED = '__unassigned__'

const emptyForm: ProjectInput = { name: '', location: '', updatedBy: '', lastUpdatedDate: '' }

// The form keeps these as plain strings (empty string = "not set" in the UI)
// and we translate to the nullable shape the DB/IPC layer expects on save —
// keeps the inputs simple controlled components without `value={x ?? ''}` everywhere.
function toInput(form: typeof emptyForm): ProjectInput {
  return {
    name: form.name.trim(),
    location: form.location?.trim() || null,
    updatedBy: form.updatedBy?.trim() || null,
    lastUpdatedDate: form.lastUpdatedDate?.trim() || null
  }
}

export function ProjectsPage({
  onStartHandover,
  onViewProjectPhotos
}: {
  onStartHandover?: (projectId: number) => void
  onViewProjectPhotos?: (projectId: number) => void
} = {}): React.JSX.Element {
  const [importMovement, setImportMovement] = useState(newUnitMovement)
  const pendingImport = useRef<{ path: string; batch: UnitMovementBatchInput } | null>(null)
  const [movement, setMovement] = useState(newUnitMovement)
  const [archiveProject, setArchiveProject] = useState<Project | null>(null)
  const [archiveUnits, setArchiveUnits] = useState<ItemUnitWithDetails[]>([])
  const [archiving, setArchiving] = useState(false)
  const [equipmentProject, setEquipmentProject] = useState<number | null>(null)
  const [vehicleProject, setVehicleProject] = useState<number | null>(null)
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dialogProject, setDialogProject] = useState<Project | 'new' | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [exportingId, setExportingId] = useState<number | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null)
  const [importing, setImporting] = useState(false)
  const [dragging, setDragging] = useState(false)

  const [transferProject, setTransferProject] = useState<Project | null>(null)
  const [transferUnits, setTransferUnits] = useState<ItemUnitWithDetails[]>([])
  const [selectedUnitIds, setSelectedUnitIds] = useState<Set<number>>(new Set())
  const [bulkDestProjectId, setBulkDestProjectId] = useState(UNASSIGNED)
  const [bulkTransferring, setBulkTransferring] = useState(false)

  // Shown right after a new project is created, so units can be assigned to
  // it immediately instead of bouncing to the Item Units page.
  const [assignProject, setAssignProject] = useState<Project | null>(null)
  const [assignUnits, setAssignUnits] = useState<ItemUnitWithDetails[]>([])
  const [selectedAssignUnitIds, setSelectedAssignUnitIds] = useState<Set<number>>(new Set())
  const [assigning, setAssigning] = useState(false)
  const [showCompleted, setShowCompleted] = useState(false)

  async function reload(): Promise<void> {
    try {
      setProjects(await window.api.projects.list())
    } catch (err) {
      setError(operationErrorMessage(err))
    }
  }

  useEffect(() => {
    reload()
  }, [])

  function openCreate(): void {
    setError(null)
    setForm(emptyForm)
    setDialogProject('new')
  }

  function openEdit(project: Project): void {
    setError(null)
    setForm({
      name: project.name,
      location: project.location ?? '',
      updatedBy: project.updatedBy ?? '',
      lastUpdatedDate: project.lastUpdatedDate ?? ''
    })
    setDialogProject(project)
  }

  async function handleSave(): Promise<void> {
    if (!form.name.trim()) return
    setSaving(true)
    setError(null)
    try {
      const input = toInput(form)
      if (dialogProject === 'new') {
        const created = await window.api.projects.create(input)
        setDialogProject(null)
        await reload()
        toast.success(`Project "${created.name}" created`, { description: 'You can now assign units to it.' })
        await openAssignUnits(created)
        return
      } else if (dialogProject) {
        await window.api.projects.update(dialogProject.id, input)
        toast.success(`Project "${input.name}" updated`)
      }
      setDialogProject(null)
      await reload()
    } catch (err) {
      setError(operationErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  async function toggleStatus(project: Project): Promise<void> {
    setError(null)
    try {
      if (project.status === 'active') {
        const units = await window.api.itemUnits.list({ projectId: project.id })
        setArchiveUnits(units.filter((u) => u.status !== 'Retired-Damaged'))
        setMovement(newUnitMovement())
        setArchiveProject(project)
      } else {
        await window.api.projects.setStatus(project.id, 'active')
        await reload()
      }
    } catch (err) { setError(operationErrorMessage(err)) }
  }
  async function archive(): Promise<void> {
    if (!archiveProject) return
    setArchiving(true); setError(null)
    try {
      await window.api.projects.setStatus(archiveProject.id, 'completed', archiveUnits.length ? movementForUnits(movement, archiveUnits) : undefined)
      await reload(); setArchiveProject(null)
    } catch (err) { setError(operationErrorMessage(err)) }
    finally { setArchiving(false) }
  }

  // "Export inventory sheet for [Project]" (plan's Excel Export section).
  // The main process writes straight to a fixed "Diginext Inventory Exports"
  // folder under Documents (no save-as picker — see dataHandlers.ts for why
  // native dialogs aren't usable here) and hands back exactly where it landed.
  async function handleExport(project: Project): Promise<void> {
    setExportingId(project.id)
    setError(null)
    setNotice(null)
    try {
      const result = await window.api.excel.exportProject(project.id)
      setNotice(`Exported "${project.name}" to ${result.filePath}`)
      toast.success(`Exported "${project.name}"`, { description: result.filePath })
    } catch (err) {
      setError(operationErrorMessage(err))
    } finally {
      setExportingId(null)
    }
  }

  async function runImport(sourcePath: string): Promise<void> {
    setImporting(true)
    setError(null)
    setNotice(null)
    setImportSummary(null)
    try {
      if (pendingImport.current?.path !== sourcePath) {
        const units = await window.api.itemUnits.list()
        const details = pendingImport.current ? { ...importMovement, requestId: crypto.randomUUID() } : importMovement
        pendingImport.current = { path: sourcePath, batch: movementForUnits(details, units) }
      }
      const summary = await window.api.excel.importProject(sourcePath, undefined, false, pendingImport.current.batch)
      if (!summary) {
        setError('This file is not a valid Diginext export (missing metadata sheet).')
      } else {
        setImportSummary(summary)
        pendingImport.current = null
        setImportMovement((previous) => ({ ...previous, requestId: crypto.randomUUID() }))
        await reload()
        const parts = [
          summary.itemsCreated    > 0 ? `${summary.itemsCreated} new item type(s)` : '',
          summary.unitsAdded      > 0 ? `${summary.unitsAdded} unit(s) added` : '',
          summary.unitsUpdated    > 0 ? `${summary.unitsUpdated} unit(s) updated` : '',
          summary.transfersCreated > 0 ? `${summary.transfersCreated} transfer(s) recorded` : '',
        ].filter(Boolean).join(' · ')
        toast.success(`Imported "${summary.projectName}"`, { description: parts || 'No changes detected.' })
      }
    } catch (err) {
      setError(operationErrorMessage(err))
    } finally {
      setImporting(false)
    }
  }

  async function handleImport(files: FileList | null): Promise<void> {
    const file = files?.[0]
    if (!file) return
    await runImport(window.api.photos.pathForFile(file))
  }

  async function handleBrowse(): Promise<void> {
    const filePath = await window.api.dialog.openFile()
    if (filePath) await runImport(filePath)
  }

  async function openTransferUnits(project: Project): Promise<void> {
    setMovement(newUnitMovement())
    setError(null)
    setTransferProject(project)
    setSelectedUnitIds(new Set())
    setBulkDestProjectId(UNASSIGNED)
    try {
      const units = await window.api.itemUnits.list({ projectId: project.id })
      setTransferUnits(units)
    } catch (err) {
      setError(operationErrorMessage(err))
    }
  }

  function toggleUnitSelected(unitId: number): void {
    setSelectedUnitIds((prev) => {
      const next = new Set(prev)
      if (next.has(unitId)) next.delete(unitId)
      else next.add(unitId)
      return next
    })
  }

  async function handleBulkTransfer(): Promise<void> {
    if (!transferProject || selectedUnitIds.size === 0) return
    const toProjectId = bulkDestProjectId === UNASSIGNED ? null : Number(bulkDestProjectId)
    setBulkTransferring(true)
    setError(null)
    try {
      const selected = transferUnits.filter((u) => selectedUnitIds.has(u.id))
      // One atomic batch: assignments + transfer-log rows commit together.
      await window.api.itemUnits.move({
        unitIds: selected.map((u) => u.id),
        toProjectId,
        date: movement.eventDate,
        movement: movementForUnits(movement, selected),
        transferredBy: null,
        authorizedBy: null,
        notes: null
      })
      const destName = toProjectId
        ? (projects?.find((p) => p.id === toProjectId)?.name ?? 'another project')
        : 'Available'
      const lines = selected.map((u) => `${u.itemName}${u.serialId ? ` (${u.serialId})` : ''}`)
      toast.success(`${selected.length} unit(s) transferred to ${destName}`, {
        description: lines.join(', ')
      })
      setTransferProject(null)
      await reload()
    } catch (err) {
      setError(operationErrorMessage(err))
    } finally {
      setBulkTransferring(false)
    }
  }

  async function openAssignUnits(project: Project): Promise<void> {
    setMovement(newUnitMovement())
    setError(null)
    setAssignProject(project)
    setSelectedAssignUnitIds(new Set())
    try {
      const units = await window.api.itemUnits.list({})
      // "Assignable" stock = units not currently deployed to an *active*
      // project and not retired. This includes unassigned units AND units
      // stranded on a completed/archived project (gear that came back when a
      // site closed) — so it can be put straight onto a new project. Moving a
      // unit that's live on another active project still goes through Transfer.
      const activeIds = new Set((projects ?? []).filter((p) => p.status === 'active').map((p) => p.id))
      setAssignUnits(
        units.filter(
          (u) =>
            u.status !== 'Retired-Damaged' &&
            u.assignedProjectId !== project.id &&
            (u.assignedProjectId === null || !activeIds.has(u.assignedProjectId))
        )
      )
    } catch (err) {
      setError(operationErrorMessage(err))
    }
  }

  function toggleAssignUnitSelected(unitId: number): void {
    setSelectedAssignUnitIds((prev) => {
      const next = new Set(prev)
      if (next.has(unitId)) next.delete(unitId)
      else next.add(unitId)
      return next
    })
  }

  async function handleAssignUnits(): Promise<void> {
    if (!assignProject || selectedAssignUnitIds.size === 0) return
    setAssigning(true)
    setError(null)
    try {
      const selected = assignUnits.filter((u) => selectedAssignUnitIds.has(u.id))
      // One atomic batch: assignments + transfer-log rows commit together.
      await window.api.itemUnits.move({
        unitIds: selected.map((u) => u.id),
        toProjectId: assignProject.id,
        date: movement.eventDate,
        movement: movementForUnits(movement, selected),
        transferredBy: null,
        authorizedBy: null,
        notes: null
      })
      const lines = selected.map((u) => `${u.itemName}${u.serialId ? ` (${u.serialId})` : ''}`)
      toast.success(`${selected.length} unit(s) assigned to ${assignProject.name}`, {
        description: lines.join(', ')
      })
      setAssignProject(null)
      await reload()
    } catch (err) {
      setError(operationErrorMessage(err))
    } finally {
      setAssigning(false)
    }
  }

  // Group units by their parent item so the assign-units picker reads as
  // "Item -> its units" rather than one flat list.
  const groupedAssignUnits = (() => {
    const groups = new Map<number, { itemCategory: string; itemName: string; units: ItemUnitWithDetails[] }>()
    for (const unit of assignUnits) {
      const group = groups.get(unit.itemId) ?? { itemCategory: unit.itemCategory, itemName: unit.itemName, units: [] }
      group.units.push(unit)
      groups.set(unit.itemId, group)
    }
    return Array.from(groups.entries()).sort(([, a], [, b]) =>
      `${a.itemCategory} ${a.itemName}`.localeCompare(`${b.itemCategory} ${b.itemName}`)
    )
  })()

  const availableAssignCount = assignUnits.length

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-page text-foreground">Projects</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Sites/regions that equipment is deployed to. Archiving keeps history but stops new
            assignments.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {(() => {
            const completedCount = (projects ?? []).filter((p) => p.status === 'completed').length
            return completedCount > 0 ? (
              <button
                type="button"
                className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                onClick={() => setShowCompleted((v) => !v)}
              >
                {showCompleted ? 'Hide completed' : `Show ${completedCount} completed`}
              </button>
            ) : null
          })()}
          <Button onClick={openCreate}>
            <Plus size={16} strokeWidth={1.5} /> Add project
          </Button>
        </div>
      </div>

      {error && dialogProject === null && transferProject === null && assignProject === null && <p role="alert" className="text-destructive text-sm">{error}</p>}
      {notice && <p className="text-sm text-success">{notice}</p>}

      <section aria-label="Import project workbook" className="space-y-3 rounded-lg border bg-card p-4">
        <h3 className="text-section">Import project workbook</h3>
        <div
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault()
            setDragging(false)
            void handleImport(event.dataTransfer.files)
          }}
          className={`flex flex-col gap-3 rounded-md border border-dashed p-3 text-sm transition-colors ${
            dragging ? 'border-primary bg-primary/5' : 'border-muted-foreground/30'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-accent text-primary">
                {importing ? (
                  <div className="size-5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                ) : (
                  <Upload className="size-5" />
                )}
              </div>
              <p className="text-muted-foreground">
                {importing
                  ? 'Importing and reconciling…'
                  : 'Drag and drop a filled-in export sheet here, or browse to select a file.'}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={importing}
              onClick={() => void handleBrowse()}
            >
              Browse files
            </Button>
          </div>
        </div>
        <section aria-label="Workbook movement" className="border-t pt-3">
          <h4 className="mb-2 text-label font-semibold">Movement details</h4>
          <UnitMovementFields value={importMovement} onChange={(value) => { pendingImport.current = null; setImportMovement({ ...value, requestId: crypto.randomUUID() }) }} />
        </section>
      </section>

      {importSummary && (
        <div className="rounded-lg border bg-accent p-4">
          <h3 className="mb-2 font-semibold">
            Import complete — {importSummary.projectName}
            {importSummary.projectCreated && (
              <span className="ml-2 rounded bg-success-surface px-1.5 py-0.5 text-xs font-normal text-success">
                new project created
              </span>
            )}
          </h3>
          <ul className="space-y-1 text-sm">
            {importSummary.itemsCreated > 0 && (
              <li>🆕 New item types created: {importSummary.itemsCreated}</li>
            )}
            <li>➕ Units added: {importSummary.unitsAdded}</li>
            <li>✏️ Units updated (audit / remarks): {importSummary.unitsUpdated}</li>
            <li>🔄 Units transferred here: {importSummary.transfersCreated}</li>
            {importSummary.unitsRemoved > 0 && (
              <li className="text-warning">
                ⚠️ Units missing from sheet (review manually): {importSummary.unitsRemoved}
              </li>
            )}
          </ul>
          {importSummary.details.length > 0 && (
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-medium">View details</summary>
              <ul className="mt-2 space-y-1 text-xs">
                {importSummary.details.map((detail, i) => (
                  <li key={i} className={detail.type === 'removed' ? 'text-warning' : ''}>
                    {detail.type === 'added' && `+ ${detail.itemName} (${detail.serialId ?? 'no serial'}) — ${detail.notes ?? ''}`}
                    {detail.type === 'removed' && `⚠ ${detail.itemName} (${detail.serialId ?? 'no serial'}) — ${detail.notes ?? ''}`}
                    {detail.type === 'transferred' &&
                      `→ ${detail.itemName} (${detail.serialId ?? 'no serial'}) from ${detail.fromProject ?? 'unknown'}`}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      <div className="overflow-hidden rounded-md border border-border">
        <table className="w-full border-collapse text-sm">
          <thead className="bg-secondary">
            <tr className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              <th className="px-3 py-2 text-left">Name</th>
              <th className="px-3 py-2 text-left">Location</th>
              <th className="px-3 py-2 text-left">Updated by</th>
              <th className="px-3 py-2 text-left">Last updated</th>
              <th className="px-3 py-2 text-left">Status</th>
              <th className="w-52 px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {projects?.filter((p) => showCompleted || p.status === 'active').map((project, idx) => (
              <tr
                key={project.id}
                className={`group h-9 border-t border-border transition-colors duration-150 hover:bg-accent ${
                  idx % 2 === 0 ? 'bg-background' : 'bg-secondary/50'
                }`}
              >
                <td className="px-3 py-2 font-medium text-foreground">{project.name}<Button variant="ghost" aria-label={`Equipment history at ${project.name}`} onClick={() => setEquipmentProject(project.id)}>Equipment history</Button><Button variant="ghost" aria-label={`Vehicles at ${project.name}`} onClick={() => setVehicleProject(project.id)}>Vehicles</Button></td>
                <td className="px-3 py-2 text-muted-foreground">{project.location ?? '—'}</td>
                <td className="px-3 py-2 text-muted-foreground">{project.updatedBy ?? '—'}</td>
                <td className="px-3 py-2 text-muted-foreground">{project.lastUpdatedDate ?? '—'}</td>
                <td className="px-3 py-2">
                  <span
                    className={`inline-block rounded-sm px-1.5 py-0.5 text-[11px] font-medium ${
                      project.status === 'active'
                        ? 'bg-success-surface text-success'
                        : 'bg-secondary text-muted-foreground'
                    }`}
                  >
                    {project.status === 'active' ? 'Active' : 'Completed'}
                  </span>
                </td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-0.5">
                    <Button
                      variant="ghost"
                      size="icon"
                      title={`Export inventory sheet for ${project.name}`}
                      disabled={exportingId === project.id}
                      onClick={() => handleExport(project)}
                    >
                      <Download size={14} strokeWidth={1.5} />
                    </Button>
                    <Button variant="ghost" size="icon" title="Edit" onClick={() => openEdit(project)}>
                      <Pencil size={14} strokeWidth={1.5} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Toolbox photos for this project"
                      onClick={() => onViewProjectPhotos?.(project.id)}
                    >
                      <Images size={14} strokeWidth={1.5} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Assign units to this project"
                      onClick={() => openAssignUnits(project)}
                    >
                      <PackagePlus size={14} strokeWidth={1.5} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Transfer units out of this project"
                      onClick={() => openTransferUnits(project)}
                    >
                      <ArrowRightLeft size={14} strokeWidth={1.5} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Start handover for this project"
                      onClick={() => onStartHandover?.(project.id)}
                    >
                      <ClipboardCheck size={14} strokeWidth={1.5} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title={project.status === 'active' ? 'Archive' : 'Reactivate'}
                      onClick={() => toggleStatus(project)}
                    >
                      {project.status === 'active' ? (
                        <Archive size={14} strokeWidth={1.5} />
                      ) : (
                        <RotateCcw size={14} strokeWidth={1.5} />
                      )}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
            {projects?.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-12 text-center">
                  <FolderKanban size={40} strokeWidth={1.5} className="mx-auto mb-2 text-muted-foreground" />
                  <p className="text-sm font-medium text-foreground">No projects yet</p>
                  <p className="mt-0.5 mb-3 text-xs text-muted-foreground">
                    Add your first project site to start assigning equipment.
                  </p>
                  <Button size="sm" onClick={openCreate}>
                    <Plus size={14} strokeWidth={1.5} /> Add project
                  </Button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {equipmentProject !== null && <ProjectUnitHistory id={equipmentProject} />}
      {vehicleProject !== null && <ProjectVehicles key={vehicleProject} id={vehicleProject} />}

      <Sheet open={dialogProject !== null} onOpenChange={(open) => !open && setDialogProject(null)}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{dialogProject === 'new' ? 'Add project' : 'Edit project'}</SheetTitle>
            <SheetDescription>Project name is required. Site details appear in the project workbook.</SheetDescription>
          </SheetHeader>

          <SheetBody className="flex flex-col gap-3">
            {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
            <div className="flex flex-col gap-1">
              <Label htmlFor="project-name">Name</Label>
              <Input
                id="project-name"
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. At North Copenhagen"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="project-location">Location</Label>
              <Input
                id="project-location"
                value={form.location ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <Label htmlFor="project-updated-by">Updated by</Label>
                <Input
                  id="project-updated-by"
                  value={form.updatedBy ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, updatedBy: e.target.value }))}
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="project-last-updated">Last updated date</Label>
                <Input
                  id="project-last-updated"
                  type="date"
                  value={form.lastUpdatedDate ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, lastUpdatedDate: e.target.value }))}
                />
              </div>
            </div>
          </SheetBody>

          <SheetFooter>
            <Button variant="outline" onClick={() => setDialogProject(null)}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={saving || !form.name.trim()}>
              {saving ? 'Saving…' : dialogProject === 'new' ? 'Create' : 'Save changes'}
            </Button>
            <span role="status" className="sr-only">{saving ? 'Saving project' : ''}</span>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Sheet open={archiveProject !== null} onOpenChange={(open) => !open && !archiving && setArchiveProject(null)}><SheetContent>
        <SheetHeader><SheetTitle>Archive project</SheetTitle><SheetDescription>Return the project's equipment to Available and retain its dated stays.</SheetDescription></SheetHeader>
        <SheetBody>{error && <p role="alert">{error}</p>}<p>{archiveProject?.name} · {archiveUnits.length} units returning</p>{archiveUnits.length > 0 && <UnitMovementFields value={movement} onChange={setMovement} />}</SheetBody>
        <SheetFooter><Button disabled={archiving} variant="outline" onClick={() => setArchiveProject(null)}>Cancel</Button><Button disabled={archiving} onClick={archive}>Archive project</Button></SheetFooter>
      </SheetContent></Sheet>
      <Sheet open={transferProject !== null} onOpenChange={(open) => !open && setTransferProject(null)}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Transfer units</SheetTitle>
            <SheetDescription>
              {transferProject
                ? `Move selected units out of "${transferProject.name}" to another project.`
                : ''}
            </SheetDescription>
          </SheetHeader>

          <SheetBody className="flex flex-col gap-3">
            {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
            <div className="max-h-80 shrink-0 overflow-y-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10" />
                    <TableHead>Item</TableHead>
                    <TableHead>Serial / ID</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {transferUnits.map((unit) => (
                    <TableRow key={unit.id}>
                      <TableCell>
                        <input
                          type="checkbox"
                          checked={selectedUnitIds.has(unit.id)}
                          onChange={() => toggleUnitSelected(unit.id)}
                        />
                      </TableCell>
                      <TableCell>
                        {unit.itemCategory} — {unit.itemName}
                      </TableCell>
                      <TableCell className="font-medium">{unit.serialId ?? '—'}</TableCell>
                    </TableRow>
                  ))}
                  {transferUnits.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={3} className="text-muted-foreground text-center">
                        No units assigned to this project.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label>Destination project</Label>
              <Select value={bulkDestProjectId} onValueChange={setBulkDestProjectId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={UNASSIGNED}>Available (unassigned)</SelectItem>
                  {projects
                    ?.filter((p) => p.id !== transferProject?.id && p.status === 'active')
                    .map((project) => (
                      <SelectItem key={project.id} value={String(project.id)}>
                        {project.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          <UnitMovementFields value={movement} onChange={setMovement} />
          </SheetBody>

          <SheetFooter>
            <Button variant="outline" onClick={() => setTransferProject(null)}>
              Cancel
            </Button>
            <Button onClick={handleBulkTransfer} disabled={bulkTransferring || selectedUnitIds.size === 0}>
              Transfer {selectedUnitIds.size > 0 ? `(${selectedUnitIds.size})` : ''}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Sheet open={assignProject !== null} onOpenChange={(open) => !open && setAssignProject(null)}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Assign units to {assignProject?.name}</SheetTitle>
            <SheetDescription>
              {availableAssignCount > 0
                ? `${availableAssignCount} available unit${availableAssignCount === 1 ? '' : 's'} ready to assign. To move units from another project, use the Transfer button (⇄) instead.`
                : 'No available units right now. To move units from another project, use the Transfer button (⇄).'}
            </SheetDescription>
          </SheetHeader>

          <SheetBody className="rounded-none border-0 p-0">
            {error && <p role="alert" className="p-4 text-destructive text-sm">{error}</p>}
            {groupedAssignUnits.map(([itemId, group]) => (
              <div key={itemId} className="border-b last:border-b-0">
                <div className="bg-muted/50 px-3 py-1.5 text-sm font-medium">
                  {group.itemCategory} — {group.itemName}
                </div>
                <Table>
                  <TableBody>
                    {group.units.map((unit) => (
                      <TableRow key={unit.id}>
                        <TableCell className="w-10">
                          <input
                            type="checkbox"
                            checked={selectedAssignUnitIds.has(unit.id)}
                            onChange={() => toggleAssignUnitSelected(unit.id)}
                          />
                        </TableCell>
                        <TableCell className="font-medium">{unit.serialId ?? '(no serial)'}</TableCell>
                        <TableCell className="text-muted-foreground text-xs">
                          {unit.projectName ? `Returning from ${unit.projectName}` : 'Available'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ))}
            {assignUnits.length === 0 && (
              <p className="text-muted-foreground p-4 text-center text-sm">No units to assign yet.</p>
            )}
          <div className="p-3"><UnitMovementFields value={movement} onChange={setMovement} /></div>
          </SheetBody>

          <SheetFooter>
            <Button variant="outline" onClick={() => setAssignProject(null)}>
              Skip
            </Button>
            <Button onClick={handleAssignUnits} disabled={assigning || selectedAssignUnitIds.size === 0}>
              Assign {selectedAssignUnitIds.size > 0 ? `(${selectedAssignUnitIds.size})` : ''}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  )
}
