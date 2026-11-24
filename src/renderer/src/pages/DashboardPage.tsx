import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import { operationErrorMessage } from '@/lib/errors'
import {
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  MoreVertical,
  Pencil,
  Search,
  TriangleAlert,
  Trash2
} from 'lucide-react'
import type { DashboardRollup, DashboardRow, ItemUnitWithDetails } from '@shared/ipc'
import { PhotoGalleryThumbnail } from '@/components/PhotoGalleryThumbnail'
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'

const ALL_CATEGORIES = '__all__'
const columnWidth = {
  disclosure: 36,
  item: 224,
  initialStock: 96,
  project: 120,
  available: 96,
  deployed: 108,
  actions: 48
}
const fixedWidth =
  columnWidth.disclosure + columnWidth.item + columnWidth.initialStock +
  columnWidth.available + columnWidth.deployed + columnWidth.actions

interface DerivedRow extends DashboardRow {
  // "Deployed" = units currently sitting in *active* projects (sum of the
  // per-project columns) — distinct from `totalUnits`, which also counts
  // units parked on completed projects or retired.
  deployed: number
  // The purchased baseline (`initialStock`) net of retired/written-off units —
  // i.e. the stock you actually still own. We display THIS rather than the raw
  // purchase count so retired gear doesn't masquerade as stock you have. The
  // stored initial_stock is left untouched (the edit dialog still uses the raw
  // value); this is a display-only adjustment.
  netInitialStock: number
  // Available = net initial stock − deployed. Equivalent to
  // initialStock − deployed − retired; can go negative if more has been
  // deployed than the recorded initial stock.
  derivedAvailable: number
}

function deriveRows(rollup: DashboardRollup): DerivedRow[] {
  return rollup.rows.map((row) => {
    const deployed = Object.values(row.countsByProjectId).reduce((sum, n) => sum + n, 0)
    const netInitialStock = row.initialStock - (row.retired ?? 0)
    return { ...row, deployed, netInitialStock, derivedAvailable: netInitialStock - deployed }
  })
}

interface StatCellProps {
  label: string
  value: number
  sub: string
  valueClassName?: string
}

function StatCell({ label, value, sub, valueClassName }: StatCellProps): React.JSX.Element {
  return (
    <div className="min-w-0 rounded-lg border bg-card px-3 py-2.5 sm:px-4 sm:py-3">
      <div className="text-label font-medium text-muted-foreground">{label}</div>
      <div className={cn('mt-0.5 text-metric text-card-foreground tabular-nums', valueClassName)}>
        {value}
      </div>
      <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div>
    </div>
  )
}

function NumericCell({ value }: { value: number }): React.JSX.Element {
  return (
    <td className="px-3 py-2 text-right text-sm text-muted-foreground tabular-nums">{value}</td>
  )
}

function AvailableChip({ value }: { value: number }): React.JSX.Element {
  const tone =
    value > 0
      ? 'bg-success-surface text-success'
      : value < 0
        ? 'bg-warning-surface text-warning'
        : 'bg-secondary text-muted-foreground'
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs font-medium tabular-nums', tone)}>
      {value < 0 && <>
        <TriangleAlert size={14} aria-hidden="true" />
        <span className="sr-only">Inventory discrepancy: </span>
      </>}
      {value}
    </span>
  )
}

const emptyEditForm = { category: '', name: '', initialStock: '' }

export function DashboardPage({
  categorySeed
}: {
  // Set by the sidebar's "Categories" shortcuts (see App.tsx) to pre-apply a
  // category filter when navigating here. The nonce makes repeat clicks on
  // the same category re-apply the filter even if the user changed it since.
  categorySeed?: { category: string; nonce: number } | null
}): React.JSX.Element {
  const [rollup, setRollup] = useState<DashboardRollup | null>(null)
  // Loaded once alongside the rollup and grouped client-side by item — backs
  // the per-row "show units" drill-down (client wants to see each unit's
  // unique/serial ID, and its photo, without a separate page round-trip).
  const [units, setUnits] = useState<ItemUnitWithDetails[]>([])
  const [expandedItemId, setExpandedItemId] = useState<number | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState(ALL_CATEGORIES)
  const [sortDesc, setSortDesc] = useState(false)

  const [editingItemId, setEditingItemId] = useState<number | null>(null)
  const [editForm, setEditForm] = useState(emptyEditForm)
  const [editError, setEditError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)
  const editTrigger = useRef<HTMLElement | null>(null)
  const editCategory = useRef<HTMLInputElement>(null)
  const editName = useRef<HTMLInputElement>(null)
  const editStock = useRef<HTMLInputElement>(null)
  const loadVersion = useRef(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const scrollRegion = useRef<HTMLDivElement>(null)
  const tableHead = useRef<HTMLTableSectionElement>(null)
  const [hasOverflow, setHasOverflow] = useState(false)

  const reload = useCallback(async (): Promise<void> => {
    const version = ++loadVersion.current
    setLoading(true)
    try {
      const [rollupResult, unitRows] = await Promise.all([
        window.api.dashboard.rollup(),
        window.api.itemUnits.list()
      ])
      if (version === loadVersion.current) {
        setRollup(rollupResult)
        setUnits(unitRows)
        setLoadError(null)
      }
    } catch (err) {
      if (version === loadVersion.current) setLoadError(operationErrorMessage(err))
    } finally {
      if (version === loadVersion.current) setLoading(false)
    }
  }, [])

  // Groups the flat unit list by item type so each row's drill-down can show
  // "which physical units (by serial/unique ID) make up this total" without
  // any extra IPC surface — the rollup already gives us the aggregate counts.
  const unitsByItemId = useMemo(() => {
    const map = new Map<number, ItemUnitWithDetails[]>()
    for (const unit of units) {
      // Retired/written-off units are not live inventory — they're excluded
      // from the dashboard's counts, so hide them from the drill-down too.
      // They remain visible (and filterable) on the Item Units page.
      if (unit.status === 'Retired-Damaged') continue
      const list = map.get(unit.itemId)
      if (list) list.push(unit)
      else map.set(unit.itemId, [unit])
    }
    return map
  }, [units])

  useEffect(() => {
    void reload()
    return () => { loadVersion.current += 1 }
  }, [reload])

  const projectCount = rollup?.projects.length
  useEffect(() => {
    const region = scrollRegion.current
    const header = tableHead.current
    if (!region || !header) return
    const updateViewport = () => {
      setHasOverflow(region.scrollWidth > region.clientWidth)
      const height = header.getBoundingClientRect().height
      region.style.setProperty('--inventory-header-height', `${height}px`)
    }
    updateViewport()
    const observer = new ResizeObserver(updateViewport)
    observer.observe(region)
    observer.observe(header)
    return () => observer.disconnect()
  }, [projectCount])

  useEffect(() => {
    if (categorySeed) setCategoryFilter(categorySeed.category)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categorySeed?.nonce])

  const allRows = useMemo(() => (rollup ? deriveRows(rollup) : []), [rollup])
  const categories = useMemo(
    () => Array.from(new Set(allRows.map((r) => r.category))).sort(),
    [allRows]
  )

  const filteredRows = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return allRows.filter((row) => {
      if (categoryFilter !== ALL_CATEGORIES && row.category !== categoryFilter) return false
      if (needle && !row.name.toLowerCase().includes(needle)) return false
      return true
    })
  }, [allRows, search, categoryFilter])

  // Group by category (rows already arrive ordered by category, name from the
  // repository query) and sort each group's items by name per the Sort toggle.
  const groups = useMemo(() => {
    const byCategory = new Map<string, DerivedRow[]>()
    for (const row of filteredRows) {
      const list = byCategory.get(row.category)
      if (list) list.push(row)
      else byCategory.set(row.category, [row])
    }
    return Array.from(byCategory.entries()).map(([category, rows]) => ({
      category,
      rows: [...rows].sort((a, b) => (sortDesc ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name)))
    }))
  }, [filteredRows, sortDesc])

  const stats = useMemo(() => {
    const totalItems = filteredRows.length
    const categoryCount = new Set(filteredRows.map((r) => r.category)).size
    const initialStock = filteredRows.reduce((sum, r) => sum + r.netInitialStock, 0)
    const totalDeployed = filteredRows.reduce((sum, r) => sum + r.deployed, 0)
    const itemsWithAvailable = filteredRows.filter((r) => r.derivedAvailable > 0).length
    return { totalItems, categoryCount, initialStock, totalDeployed, itemsWithAvailable }
  }, [filteredRows])

  function openEdit(row: DerivedRow): void {
    editTrigger.current = document.getElementById(`inventory-actions-${row.itemId}`)
    setEditForm({ category: row.category, name: row.name, initialStock: String(row.initialStock) })
    setEditError(null)
    setSubmitted(false)
    setEditingItemId(row.itemId)
  }

  const stock = Number(editForm.initialStock)
  const invalidCategory = !editForm.category.trim()
  const invalidName = !editForm.name.trim()
  const invalidStock = !editForm.initialStock.trim() || !Number.isSafeInteger(stock) || stock < 0

  async function handleSaveEdit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (editingItemId === null || saving) return
    setSubmitted(true)
    setEditError(null)
    if (invalidCategory || invalidName || invalidStock) {
      const firstInvalid = invalidCategory ? editCategory : invalidName ? editName : editStock
      requestAnimationFrame(() => firstInvalid.current?.focus())
      return
    }
    setSaving(true)
    try {
      await window.api.items.update(editingItemId, { ...editForm, initialStock: stock })
      setEditingItemId(null)
      void reload()
    } catch (err) {
      setEditError(operationErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(row: DerivedRow): Promise<void> {
    if (!confirm(`Delete "${row.name}"? This only works if it has no recorded units.`)) return
    setActionError(null)
    try {
      await window.api.items.delete(row.itemId)
      await reload()
    } catch (err) {
      setActionError(operationErrorMessage(err))
    }
  }

  if (!rollup) {
    return (
      <div className="space-y-3 p-4">
        <h1 ref={heading} tabIndex={-1} className="text-page">Main inventory</h1>
        {loadError ? (
          <DashboardReadError error={loadError} loading={loading} onRetry={reload} />
        ) : (
          <p role="status" className="loading-status">Loading…</p>
        )}
      </div>
    )
  }

  const columns = 6 + rollup.projects.length
  const matrixStyle = {
    '--inventory-disclosure-width': `${columnWidth.disclosure}px`
  } as CSSProperties

  return (
    <div className="inventory-page flex h-full flex-col">
      <div className="shrink-0 border-b bg-secondary px-4 pt-4 pb-3">
        <h1 ref={heading} tabIndex={-1} className="text-page">Main inventory</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Units at active projects and available stock.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
          <StatCell label="Total items" value={stats.totalItems} sub={`${stats.categoryCount} categories`} />
          <StatCell label="Initial stock" value={stats.initialStock} sub="Units owned, excluding retired" />
          <StatCell
            label="Total deployed"
            value={stats.totalDeployed}
            sub={`Across ${rollup.projects.length} active project${rollup.projects.length === 1 ? '' : 's'}`}
          />
          <StatCell
            label="Items available"
            value={stats.itemsWithAvailable}
            sub="Item types with stock"
            valueClassName={stats.itemsWithAvailable > 0 ? 'text-success' : undefined}
          />
        </div>
      </div>

      <div className="shrink-0 border-b px-4 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-[1_1_12rem] sm:max-w-64">
            <Search
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              aria-label="Search items"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search items…"
              className="pl-8"
            />
          </div>
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger aria-label="Category filter" className="min-w-0 flex-[1_1_10rem] sm:max-w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_CATEGORIES}>All categories</SelectItem>
              {categories.map((category) => (
                <SelectItem key={category} value={category}>{category}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" className="ml-auto" onClick={() => setSortDesc((descending) => !descending)}>
            <ArrowUpDown aria-hidden="true" /> Sort {sortDesc ? 'Z–A' : 'A–Z'}
          </Button>
        </div>
        {hasOverflow && <p id="inventory-scroll-hint" className="mt-2 text-xs text-muted-foreground">
          Scroll horizontally for more columns.
        </p>}
      </div>

      {loadError && (
        <DashboardReadError error={loadError} loading={loading} onRetry={reload} previousData />
      )}
      {actionError && <p role="alert" className="px-4 py-2 text-sm text-destructive">{actionError}</p>}

      <div
        ref={scrollRegion}
        role="region"
        aria-label="Inventory matrix"
        aria-describedby={hasOverflow ? 'inventory-scroll-hint' : undefined}
        tabIndex={hasOverflow ? 0 : undefined}
        className="inventory-scroll min-h-0 flex-1 overflow-auto"
        style={matrixStyle}
      >
        <table
          aria-label="Stock by item and project"
          className="w-full table-fixed border-separate border-spacing-0 text-sm"
          style={{ minWidth: fixedWidth + columnWidth.project * rollup.projects.length }}
        >
          <colgroup>
            <col style={{ width: columnWidth.disclosure }} />
            <col />
            <col style={{ width: columnWidth.initialStock }} />
            {rollup.projects.map((project) => <col key={project.id} style={{ width: columnWidth.project }} />)}
            <col style={{ width: columnWidth.available }} />
            <col style={{ width: columnWidth.deployed }} />
            <col style={{ width: columnWidth.actions }} />
          </colgroup>
          <thead ref={tableHead} className="sticky top-0 z-20 bg-secondary text-label text-muted-foreground [&_th]:font-semibold">
            <tr className="[&>th]:border-b [&>th]:align-bottom">
              <th scope="col" className="inventory-disclosure"><span className="sr-only">Details</span></th>
              <th scope="col" aria-sort={sortDesc ? 'descending' : 'ascending'} className="inventory-item border-r px-3 py-2 text-left">Item</th>
              <th scope="col" title="Units owned, excluding retired or damaged units" className="px-3 py-2 text-right">Initial stock</th>
              {rollup.projects.map((project) => (
                <th key={project.id} scope="col" className="px-3 py-2 text-right wrap-anywhere">{project.name}</th>
              ))}
              <th scope="col" title="Initial stock minus total deployed" className="px-3 py-2 text-right">Available</th>
              <th scope="col" className="px-3 py-2 text-right">Total deployed</th>
              <th scope="col"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          {groups.map((group) => (
            <tbody key={group.category}>
              <tr className="bg-muted">
                <th scope="rowgroup" colSpan={columns} className="border-b text-left text-label font-semibold text-muted-foreground">
                  <div className="inventory-context px-3 py-2 wrap-anywhere">{group.category}</div>
                </th>
              </tr>
              {group.rows.map((row) => {
                const rowUnits = unitsByItemId.get(row.itemId) ?? []
                const expanded = expandedItemId === row.itemId
                return (
                  <Fragment key={row.itemId}>
                    <tr data-expanded={expanded} className="inventory-row h-9 [&>td]:border-b [&>th]:border-b">
                      <td className="inventory-disclosure text-center">
                        <Button
                          variant="ghost"
                          size="icon"
                          type="button"
                          onClick={() => setExpandedItemId(expanded ? null : row.itemId)}
                          aria-label={`Individual units for ${row.name}`}
                          aria-expanded={expanded}
                          className="text-muted-foreground"
                        >
                          {expanded ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
                        </Button>
                      </td>
                      <th scope="row" className="inventory-item border-r px-3 py-2 text-left font-medium wrap-anywhere">{row.name}</th>
                      <NumericCell value={row.netInitialStock} />
                      {rollup.projects.map((project) => (
                        <NumericCell key={project.id} value={row.countsByProjectId[project.id] ?? 0} />
                      ))}
                      <td className="px-3 py-1 text-right"><AvailableChip value={row.derivedAvailable} /></td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">{row.deployed}</td>
                      <td className="text-center">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              id={`inventory-actions-${row.itemId}`}
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Actions for ${row.name}`}
                              className="text-muted-foreground data-[state=open]:bg-selected"
                            >
                              <MoreVertical aria-hidden="true" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="end"
                            onCloseAutoFocus={(event) => {
                              if (editTrigger.current) event.preventDefault()
                            }}
                          >
                            <DropdownMenuItem onSelect={() => openEdit(row)}><Pencil /> Edit</DropdownMenuItem>
                            <DropdownMenuItem variant="destructive" onSelect={() => void handleDelete(row)}><Trash2 /> Delete</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    </tr>
                    {expanded && (
                      <tr className="bg-secondary">
                        <td colSpan={columns} className="border-b">
                          <div className="inventory-context px-3 py-3">
                            <UnitDetails units={rowUnits} itemName={row.name} />
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          ))}
          {filteredRows.length === 0 && (
            <tbody>
              <tr>
                <td colSpan={columns}>
                  <div role="status" className="inventory-context px-4 py-10 text-center">
                    <Search size={28} aria-hidden="true" className="mx-auto mb-2 text-muted-foreground" />
                    <p className="font-medium">{allRows.length === 0 ? 'No items yet' : 'No items match these filters'}</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {allRows.length === 0 ? 'Add an item type in Items to start tracking stock.' : 'Try a different search or category.'}
                    </p>
                  </div>
                </td>
              </tr>
            </tbody>
          )}
        </table>
      </div>

      <Sheet open={editingItemId !== null} onOpenChange={(open) => {
        if (!open && !saving) setEditingItemId(null)
      }}>
        <SheetContent closeDisabled={saving} onCloseAutoFocus={(event) => {
          event.preventDefault()
          const trigger = editTrigger.current
          editTrigger.current = null
          if (trigger?.isConnected) trigger.focus()
          else heading.current?.focus()
        }}>
          <SheetHeader>
            <SheetTitle>Edit item</SheetTitle>
            <SheetDescription>Change the item type. Category, name, and initial stock are required.</SheetDescription>
          </SheetHeader>
          <form noValidate onSubmit={handleSaveEdit} className="flex min-h-0 flex-1 flex-col">
            <SheetBody className="space-y-3">
              {editError && <p role="alert" className="rounded-md bg-destructive-surface p-3 text-sm text-destructive">{editError}</p>}
              <div className="space-y-1">
                <Label htmlFor="dash-edit-category">Category</Label>
                <Input
                  id="dash-edit-category" ref={editCategory} required readOnly={saving}
                  aria-invalid={submitted && invalidCategory ? true : undefined}
                  aria-describedby={submitted && invalidCategory ? 'dash-category-error' : undefined}
                  value={editForm.category}
                  onChange={(event) => setEditForm((form) => ({ ...form, category: event.target.value }))}
                />
                {submitted && invalidCategory && <p id="dash-category-error" className="text-sm text-destructive">Enter a category.</p>}
              </div>
              <div className="space-y-1">
                <Label htmlFor="dash-edit-name">Name</Label>
                <Input
                  id="dash-edit-name" ref={editName} required readOnly={saving}
                  aria-invalid={submitted && invalidName ? true : undefined}
                  aria-describedby={submitted && invalidName ? 'dash-name-error' : undefined}
                  value={editForm.name}
                  onChange={(event) => setEditForm((form) => ({ ...form, name: event.target.value }))}
                />
                {submitted && invalidName && <p id="dash-name-error" className="text-sm text-destructive">Enter an item name.</p>}
              </div>
              <div className="space-y-1">
                <Label htmlFor="dash-edit-stock">Initial stock</Label>
                <Input
                  id="dash-edit-stock" ref={editStock} type="number" min={0} step={1} required readOnly={saving}
                  aria-invalid={submitted && invalidStock ? true : undefined}
                  aria-describedby={submitted && invalidStock ? 'dash-stock-error' : undefined}
                  value={editForm.initialStock}
                  onChange={(event) => setEditForm((form) => ({ ...form, initialStock: event.target.value }))}
                />
                {submitted && invalidStock && <p id="dash-stock-error" className="text-sm text-destructive">Enter a whole number of zero or more.</p>}
              </div>
            </SheetBody>
            <SheetFooter>
              <Button type="button" variant="outline" disabled={saving} onClick={() => setEditingItemId(null)}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</Button>
              <span role="status" className="sr-only">{saving ? 'Saving item changes' : ''}</span>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>
    </div>
  )
}

function DashboardReadError({ error, loading, onRetry, previousData = false }: {
  error: string
  loading: boolean
  onRetry: () => Promise<void>
  previousData?: boolean
}): React.JSX.Element {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b bg-destructive-surface px-4 py-2">
      <p role="alert" className="min-w-0 flex-1 text-sm text-destructive">
        {previousData && 'Showing the last loaded inventory. '}{error}
      </p>
      <Button type="button" variant="outline" disabled={loading} onClick={() => void onRetry()}>
        {loading ? 'Retrying…' : 'Retry'}
      </Button>
      <span role="status" className="sr-only">{loading ? 'Retrying inventory' : ''}</span>
    </div>
  )
}

function UnitDetails({ units, itemName }: { units: ItemUnitWithDetails[]; itemName: string }): React.JSX.Element {
  if (units.length === 0) {
    return <p className="text-sm text-muted-foreground">No individually tracked units recorded for this item yet.</p>
  }

  return (
    <table aria-label={`Individual units for ${itemName}`} className="w-full table-fixed rounded-md border bg-background text-left text-xs wrap-anywhere">
      <thead className="bg-muted text-muted-foreground">
        <tr>
          <th scope="col" className="px-2 py-2">Serial / unique ID</th>
          <th scope="col" className="px-2 py-2">Project</th>
          <th scope="col" className="px-2 py-2">Status</th>
          <th scope="col" className="px-2 py-2">Photo</th>
        </tr>
      </thead>
      <tbody>
        {units.map((unit) => (
          <tr key={unit.id} className="border-t">
            <th scope="row" className="px-2 py-2 font-medium">{unit.serialId ? <span className="inventory-id">{unit.serialId}</span> : 'No serial'}</th>
            <td className="px-2 py-2">{unit.projectName ?? 'Available'}</td>
            <td className="px-2 py-2">{unit.status}</td>
            <td className="px-2 py-2">
              <PhotoGalleryThumbnail
                references={unit.photoRefs.length > 0 ? unit.photoRefs : unit.photoEvidenceRef ? [unit.photoEvidenceRef] : []}
                label={unit.serialId ?? `${itemName} (unit #${unit.id})`}
              />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
