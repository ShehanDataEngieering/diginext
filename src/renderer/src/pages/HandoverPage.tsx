import { useState, useEffect } from 'react'
import { ClipboardCheck, ChevronDown, Download, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Handover } from '@shared/ipc'
import { PhotoThumbnail } from '@/components/PhotoThumbnail'
import { Button } from '@/components/ui/button'

export function HandoverPage({
  onNewHandover
}: {
  onNewHandover?: () => void
} = {}): React.JSX.Element {
  const [handovers, setHandovers] = useState<Handover[]>([])
  const [expanded, setExpanded] = useState<Set<number>>(new Set())
  const [exportingId, setExportingId] = useState<number | null>(null)

  const handleDownload = async (handoverId: number) => {
    setExportingId(handoverId)
    try {
      const result = await window.api.excel.exportHandover(handoverId)
      toast.success('Handover exported', { description: result.filePath })
    } catch (err) {
      toast.error('Export failed', { description: err instanceof Error ? err.message : String(err) })
    } finally {
      setExportingId(null)
    }
  }
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const toggleExpanded = (id: number) =>
    setExpanded((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })

  useEffect(() => {
    loadHandovers()
  }, [])

  const loadHandovers = async () => {
    try {
      setLoading(true)
      const handoverList = await window.api.handovers.list()
      setHandovers(handoverList)
      setError(null)
    } catch (err) {
      setError('Failed to load handovers')
      console.error('Error loading handovers:', err)
    } finally {
      setLoading(false)
    }
  }

  if (loading) {
    return <div className="p-4 text-sm text-muted-foreground">Loading handovers…</div>
  }

  if (error) {
    return (
      <div className="p-4">
        <div className="text-sm text-destructive">{error}</div>
      </div>
    )
  }

  const header = (
    <div className="flex items-start justify-between">
      <div>
        <h2 className="text-page text-foreground">Handover Records</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Completed project hand-overs with per-unit condition and destination.
        </p>
      </div>
      {onNewHandover && (
        <Button onClick={onNewHandover}>
          <Plus size={16} strokeWidth={1.5} /> New handover
        </Button>
      )}
    </div>
  )

  if (handovers.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        {header}
        <div className="flex flex-col items-center justify-center rounded-md border border-border py-16 text-center">
          <ClipboardCheck size={40} strokeWidth={1.5} className="mb-2 text-muted-foreground" />
          <p className="text-sm font-medium text-foreground">No handovers recorded yet</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Click "New handover" above to record a project hand-over.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {header}

      {handovers.map((handover) => {
        const open = expanded.has(handover.id)
        return (
          <div key={handover.id} className="overflow-hidden rounded-md border border-border bg-card">
            <div className="flex items-center bg-secondary hover:bg-accent transition-colors">
              <button
                onClick={() => toggleExpanded(handover.id)}
                className="flex flex-1 flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-left text-xs"
              >
                <span className="text-sm font-semibold text-foreground">{handover.projectName}</span>
                <span className="text-muted-foreground">Date: {handover.handoverDate}</span>
                <span className="text-muted-foreground">Handed over by: {handover.handedOverBy || '—'}</span>
                <span className="text-muted-foreground">Received by: {handover.receivedBy || '—'}</span>
                {handover.notes && <span className="text-muted-foreground">Notes: {handover.notes}</span>}
                <ChevronDown
                  size={14}
                  strokeWidth={1.5}
                  className={`ml-auto text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`}
                />
              </button>
              <button
                onClick={() => void handleDownload(handover.id)}
                disabled={exportingId === handover.id}
                title="Download to Excel"
                className="flex shrink-0 items-center gap-1 border-l border-border px-3 py-2 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
              >
                <Download size={14} strokeWidth={1.5} />
                {exportingId === handover.id ? 'Exporting…' : 'Excel'}
              </button>
            </div>
            {open && (
              <div>
              <p className="px-3 py-2 text-xs">{handover.evidence?.state === 'captured'
                ? 'Original evidence captured at completion'
                : handover.evidence?.state === 'pending' ? 'Physical return recorded · original evidence pending'
                : 'Legacy: original evidence unavailable; identity and metadata recovered from current records'}</p>
              <table className="w-full border-collapse text-sm">
                <thead className="bg-secondary">
                  <tr className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    <th className="px-3 py-2 text-left">Item</th>
                    <th className="px-3 py-2 text-left">Category</th>
                    <th className="px-3 py-2 text-left">Serial ID</th>
                    <th className="px-3 py-2 text-left">Condition</th>
                    <th className="px-3 py-2 text-left">Action</th>
                    <th className="px-3 py-2 text-left">Destination</th>
                    <th className="px-3 py-2 text-left">Evidence</th>
                  </tr>
                </thead>
                <tbody>
                  {handover.items.map((item, idx) => (
                    <tr
                      key={item.id}
                      className={`h-9 border-t border-border ${idx % 2 === 0 ? 'bg-card' : 'bg-secondary'}`}
                    >
                      <td className="px-3 py-2 text-foreground">{item.itemName}</td>
                      <td className="px-3 py-2 text-muted-foreground">{item.itemCategory}</td>
                      <td className="px-3 py-2 font-medium text-foreground">
                        {item.serialId || <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">{item.condition || '—'}</td>
                      <td className="px-3 py-2 text-muted-foreground">{item.action || '—'}</td>
                      <td className="px-3 py-2 text-muted-foreground">{item.transferProjectName || '—'}</td>
                      <td className="px-3 py-2">
                        {handover.evidence?.units.filter((entry) => entry.unitId === item.itemUnitId).map((entry) => {
                          const unit = entry.original ?? entry.recovered
                          return <div key={entry.unitId}>
                            <p>{unit?.auditDate ?? 'Audit date unavailable'} · {unit?.remarks ?? 'No remarks recorded'}</p>
                            {entry.entered && <p>Entered: {entry.entered.auditDate ?? '—'} · {entry.entered.remarks ?? '—'}</p>}
                            <div className="flex gap-1">{(unit?.photoRefs.length ? unit.photoRefs : unit?.photoEvidenceRef ? [unit.photoEvidenceRef] : []).map((ref) => <PhotoThumbnail key={ref} reference={ref} label={item.serialId ?? item.itemName ?? "Handover evidence"} />)}</div>
                          </div>
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {handover.signatureRef && <div className="px-3 py-2"><p>Recorded signature</p><PhotoThumbnail reference={handover.signatureRef} label="Recorded handover signature" /></div>}
              {handover.evidence?.photoLog.map((photo) => <div className="px-3 py-2" key={photo.id}><p>{photo.label}</p><PhotoThumbnail reference={photo.photoEvidenceRef} label={photo.label} /></div>)}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
