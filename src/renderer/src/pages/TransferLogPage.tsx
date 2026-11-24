import { useState, useEffect, useMemo } from 'react'
import { ArrowLeftRight, ArrowRight, ChevronDown, ChevronRight, Search } from 'lucide-react'
import { Transfer, Item, Project } from '@shared/ipc'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Input } from '@/components/ui/input'

const ALL_PROJECTS = '__all__'

export function TransferLogPage(): React.JSX.Element {
  const [transfers, setTransfers] = useState<Transfer[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [projectFilter, setProjectFilter] = useState(ALL_PROJECTS)
  const [search, setSearch] = useState('')
  const [expandedId, setExpandedId] = useState<number | null>(null)

  useEffect(() => {
    loadTransfers()
  }, [])

  const loadTransfers = async () => {
    try {
      setLoading(true)
      const [transferList, itemList, projectList] = await Promise.all([
        window.api.transfers.list(),
        window.api.items.list(),
        window.api.projects.list()
      ])
      setTransfers(transferList)
      setItems(itemList)
      setProjects(projectList)
      setError(null)
    } catch (err) {
      setError('Failed to load transfers')
      console.error('Error loading transfers:', err)
    } finally {
      setLoading(false)
    }
  }

  const itemName = (itemId: number): string => {
    const item = items.find((i) => i.id === itemId)
    return item ? `${item.category} — ${item.name}` : `Item #${itemId}`
  }

  const projectName = (projectId: number | null): string => {
    if (projectId === null) return 'Available'
    return projects.find((p) => p.id === projectId)?.name ?? `Project #${projectId}`
  }

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    const projectLabel = (id: number | null): string =>
      id === null ? 'Available' : projects.find((p) => p.id === id)?.name ?? `Project #${id}`
    return transfers.filter((t) => {
      if (projectFilter !== ALL_PROJECTS &&
          t.fromProjectId !== Number(projectFilter) && t.toProjectId !== Number(projectFilter)) return false
      if (!query) return true
      const item = items.find((i) => i.id === t.itemId)
      return [
        item ? `${item.category} — ${item.name}` : `Item #${t.itemId}`,
        t.serialId, t.date, t.status, projectLabel(t.fromProjectId), projectLabel(t.toProjectId),
        t.transferredBy, t.authorizedBy, t.notes
      ].some((value) => value?.toLowerCase().includes(query))
    })
  }, [transfers, projectFilter, search, items, projects])

  if (loading) {
    return <div className="p-4 text-sm text-muted-foreground">Loading transfers…</div>
  }

  if (error) {
    return <div className="p-4 text-sm text-destructive">{error}</div>
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-page text-foreground">Transfer Log</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Every unit movement between projects, newest first — recorded automatically on transfer.
          </p>
        </div>
        <Select value={projectFilter} onValueChange={setProjectFilter}>
          <SelectTrigger className="h-7 w-52 text-[13px]">
            <SelectValue placeholder="All projects" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_PROJECTS}>All projects</SelectItem>
            {projects.filter((p) => p.status === 'active').map((p) => (
              <SelectItem key={p.id} value={String(p.id)}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="relative w-full max-w-md">
        <Search size={14} strokeWidth={1.5} className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          aria-label="Search transfers"
          placeholder="Search items, serial IDs, projects, or notes…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-7 pl-7 text-[13px]"
        />
      </div>

      <div className="overflow-hidden rounded-md border border-border">
        <table className="w-full border-collapse text-sm">
          <thead className="bg-secondary">
            <tr className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              <th className="w-6 px-1 py-2" />
              <th className="w-28 px-3 py-2 text-left">Date</th>
              <th className="px-3 py-2 text-left">Item · Serial</th>
              <th className="px-3 py-2 text-left">Movement</th>
              <th className="w-24 px-3 py-2 text-left">Status</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((transfer, idx) => {
              const expanded = expandedId === transfer.id
              return (
                <>
                  <tr
                    key={transfer.id}
                    onClick={() => setExpandedId(expanded ? null : transfer.id)}
                    className={`h-8 cursor-pointer border-t border-border transition-colors duration-150 hover:bg-accent ${
                      expanded ? 'bg-accent' : idx % 2 === 0 ? 'bg-card' : 'bg-secondary'
                    }`}
                  >
                    <td className="px-1 py-1.5 text-center text-muted-foreground">
                      {expanded
                        ? <ChevronDown size={12} strokeWidth={1.5} />
                        : <ChevronRight size={12} strokeWidth={1.5} />}
                    </td>
                    <td className="px-3 py-1.5 whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                      {transfer.date}
                    </td>
                    <td className="px-3 py-1.5 text-foreground">
                      <span className="text-xs">{itemName(transfer.itemId)}</span>
                      {transfer.serialId && (
                        <span className="inventory-id ml-2 text-foreground">
                          · {transfer.serialId}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-1.5">
                      <span className="inline-flex items-center gap-1 text-xs">
                        <span className="text-muted-foreground">{projectName(transfer.fromProjectId)}</span>
                        <ArrowRight size={11} strokeWidth={1.5} className="shrink-0 text-muted-foreground" />
                        <span className="font-medium text-foreground">{projectName(transfer.toProjectId)}</span>
                      </span>
                    </td>
                    <td className="px-3 py-1.5">
                      <span className="inline-block rounded-sm bg-success-surface px-1.5 py-0.5 text-[11px] font-medium text-success">
                        {transfer.status}
                      </span>
                    </td>
                  </tr>
                  {expanded && (
                    <tr
                      key={`${transfer.id}-detail`}
                      className="border-t border-border bg-accent"
                    >
                      <td colSpan={5} className="px-6 py-2.5">
                        <div className="flex flex-wrap gap-6 text-xs text-muted-foreground">
                          <span><span className="font-medium text-foreground">Qty:</span> {transfer.qty}</span>
                          {transfer.transferredBy && (
                            <span><span className="font-medium text-foreground">Transferred by:</span> {transfer.transferredBy}</span>
                          )}
                          {transfer.authorizedBy && (
                            <span><span className="font-medium text-foreground">Authorized by:</span> {transfer.authorizedBy}</span>
                          )}
                          {transfer.notes && (
                            <span><span className="font-medium text-foreground">Notes:</span> {transfer.notes}</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </>
              )
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-12 text-center">
                  <ArrowLeftRight size={40} strokeWidth={1.5} className="mx-auto mb-2 text-muted-foreground" />
                  <p className="text-sm font-medium text-foreground">
                    {search.trim() || projectFilter !== ALL_PROJECTS ? 'No matching transfers' : 'No transfers recorded yet'}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {search.trim()
                      ? 'Try a different search or project filter.'
                      : projectFilter !== ALL_PROJECTS
                      ? 'No transfers for this project.'
                      : 'Transfers appear here automatically when units move between projects.'}
                  </p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
