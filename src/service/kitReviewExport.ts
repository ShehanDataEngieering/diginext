import type ExcelJS from 'exceljs'
import type { DatabaseAdapter } from '../main/db/adapter'
import type { Handover, KitCorrection, KitRelease } from '../shared/ipc'
import type { WorkbookPhotoReader } from '../main/photos/photoBuffer'

/** Append later review history; the completed handover sheets remain snapshots. */
export async function appendKitReviewExport(db: DatabaseAdapter, workbook: ExcelJS.Workbook, handover: Handover, readPhoto: WorkbookPhotoReader): Promise<void> {
  const originals = (handover.evidence?.units ?? []).filter((entry) => entry.kitCheck)
  if (!originals.length) return
  const ids = originals.map((entry) => entry.unitId)
  const placeholders = ids.map(() => '?').join(',')
  const { rows } = await db.query(`SELECT unit_id, 'correction' AS kind, payload FROM kit_corrections WHERE unit_id IN (${placeholders})
    UNION ALL SELECT unit_id, 'release' AS kind, payload FROM kit_release_events WHERE unit_id IN (${placeholders})`, [...ids,...ids])
  const events = rows.filter((row) => originals.some((entry) => entry.unitId === Number(row.unit_id) && entry.kitCheck!.requestId === (row.payload as KitCorrection | KitRelease).checkRequestId))
    .sort((a,b) => { const x=a.payload as KitCorrection | KitRelease, y=b.payload as KitCorrection | KitRelease; return x.entryTime.localeCompare(y.entryTime) || x.requestId.localeCompare(y.requestId) })
  if (!events.length) return
  const history = workbook.addWorksheet('Kit review history')
  history.addRow(['Record', 'Unit', 'Original check', 'Original checklist version', 'Correction version / release decision', 'Reason', 'Recorded condition', 'Recorded answers', 'Verified actor', 'Entry Time'])
  const media = workbook.addWorksheet('Kit review photos')
  let photoRow = 2
  for (const row of events) {
    const record = row.payload as KitCorrection | KitRelease
    const original = originals.find((entry) => entry.unitId === Number(row.unit_id) && entry.kitCheck!.requestId === record.checkRequestId)!.kitCheck!
    const correction = row.kind === 'correction' ? record as KitCorrection : null
    const release = row.kind === 'release' ? record as KitRelease : null
    history.addRow([row.kind, original.original.serialId ?? `Unit #${row.unit_id}`, record.checkRequestId, original.checklist.version,
      correction?.version ?? release!.decision, record.reason, record.condition, JSON.stringify(correction?.answers ?? release?.restoration?.answers ?? []), record.entryActor, record.entryTime])
    for (const ref of correction?.photoRefs ?? release?.restoration?.photoRefs ?? []) {
      const photo = await readPhoto(ref)
      if (!photo) throw new Error('Recorded review photo is unavailable.')
      media.getCell(`A${photoRow}`).value = `${record.requestId} · ${record.checkRequestId}`
      const image = workbook.addImage({buffer:photo.buffer,extension:photo.extension} as unknown as Parameters<typeof workbook.addImage>[0])
      media.addImage(image,{tl:{col:0,row:photoRow},ext:{width:420,height:300}})
      photoRow += 18
    }
  }
  history.columns.forEach((column) => { column.width = 30 })
}
