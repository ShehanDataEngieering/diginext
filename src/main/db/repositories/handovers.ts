import type { DatabaseAdapter } from '../adapter'
import { getItemUnitById } from './itemUnits'
import { protectPhotoReferences } from './photoObjects'
import { HANDOVER_ACTIONS } from '../../../shared/ipc'
import type { Handover, HandoverInput, HandoverItem } from '../../../shared/ipc'

interface HandoverRow {
  id: number
  project_id: number
  project_name: string | null
  handover_date: string
  handed_over_by: string | null
  received_by: string | null
  notes: string | null
  signature_ref: string | null
}

interface HandoverItemRow {
  id: number
  handover_id: number
  item_unit_id: number
  serial_id: string | null
  item_name: string | null
  item_category: string | null
  condition: string | null
  action: string | null
  transfer_project_id: number | null
  transfer_project_name: string | null
}

function toHandoverItem(row: HandoverItemRow): HandoverItem {
  return {
    id: Number(row.id),
    handoverId: Number(row.handover_id),
    itemUnitId: Number(row.item_unit_id),
    serialId: row.serial_id,
    itemName: row.item_name,
    itemCategory: row.item_category,
    condition: row.condition,
    action: row.action,
    transferProjectId: row.transfer_project_id ? Number(row.transfer_project_id) : null,
    transferProjectName: row.transfer_project_name
  }
}

function toHandover(row: HandoverRow, items: HandoverItem[]): Handover {
  return {
    id: Number(row.id),
    projectId: Number(row.project_id),
    projectName: row.project_name,
    handoverDate: row.handover_date,
    handedOverBy: row.handed_over_by,
    receivedBy: row.received_by,
    notes: row.notes,
    signatureRef: row.signature_ref,
    items
  }
}

const SELECT_HANDOVER = `
  SELECT h.*, p.name AS project_name
  FROM handovers h
  JOIN projects p ON p.id = h.project_id
`

const SELECT_HANDOVER_ITEMS = `
  SELECT hi.*, u.serial_id, i.name AS item_name, i.category AS item_category, tp.name AS transfer_project_name
  FROM handover_items hi
  JOIN item_units u ON u.id = hi.item_unit_id
  JOIN items i ON i.id = u.item_id
  LEFT JOIN projects tp ON tp.id = hi.transfer_project_id
  WHERE hi.handover_id = ?
`

async function getItemsForHandover(db: DatabaseAdapter, handoverId: number): Promise<HandoverItem[]> {
  const { rows } = await db.query(SELECT_HANDOVER_ITEMS, [handoverId])
  return (rows as unknown as HandoverItemRow[]).map(toHandoverItem)
}

export async function listHandovers(db: DatabaseAdapter): Promise<Handover[]> {
  const { rows } = await db.query(`${SELECT_HANDOVER} ORDER BY h.handover_date DESC, h.id DESC`)
  const handoverRows = rows as unknown as HandoverRow[]
  const handovers: Handover[] = []
  for (const row of handoverRows) {
    const items = await getItemsForHandover(db, row.id)
    handovers.push(await withEvidence(db, toHandover(row, items)))
  }
  return handovers
}

export async function getHandoversByProject(db: DatabaseAdapter, projectId: number): Promise<Handover[]> {
  const { rows } = await db.query(
    `${SELECT_HANDOVER} WHERE h.project_id = ? ORDER BY h.handover_date DESC, h.id DESC`,
    [projectId]
  )
  const handoverRows = rows as unknown as HandoverRow[]
  const handovers: Handover[] = []
  for (const row of handoverRows) {
    const items = await getItemsForHandover(db, row.id)
    handovers.push(await withEvidence(db, toHandover(row, items)))
  }
  return handovers
}

export async function getHandoverById(db: DatabaseAdapter, id: number): Promise<Handover | null> {
  const row = await db.queryOne(`${SELECT_HANDOVER} WHERE h.id = ?`, [id])
  if (!row) return null
  const items = await getItemsForHandover(db, id)
  return withEvidence(db, toHandover(row as unknown as HandoverRow, items))
}

async function withEvidence(db: DatabaseAdapter, handover: Handover): Promise<Handover> {
  const snapshot = await db.queryOne('SELECT payload FROM handover_snapshots WHERE handover_id = ?', [handover.id])
  if (snapshot) return snapshot.payload as Handover
  const units: NonNullable<Handover['evidence']>['units'] = []
  for (const item of handover.items) units.push({ unitId: item.itemUnitId, original: null,
    recovered: await getItemUnitById(db, item.itemUnitId), entered: null, checklistAnswers: null })
  return { ...handover, evidence: { state: 'legacy', capturedAt: null, photoLog: [], units } }
}

interface UnitSnapshotRow {
  item_id: number
  serial_id: string | null
  remarks: string | null
  audit_date: string | null
}

// Folds a unit's recorded condition into its remarks so a non-"Good" state
// isn't lost the moment the gear goes back into the pool — the next person to
// assign it sees the flag on the unit itself, not only buried in the handover
// record. "Good" (or blank) leaves remarks untouched.
function appendCondition(remarks: string | null, condition: string | null, date: string): string | null {
  if (!condition || condition === 'Good') return remarks
  const note = `[${date} handover: ${condition}]`
  return remarks ? `${remarks} ${note}` : note
}

/**
 * Records a project close-out handover and applies every consequence in ONE
 * transaction: the handover header + per-unit rows, each unit's follow-up
 * mutation (return / retire / transfer), any transfer-log entries, and marking
 * the project completed. Either the whole close-out lands or none of it does —
 * no more half-applied handovers leaving gear stranded on a "completed" site.
 */
export async function createHandover(db: DatabaseAdapter, input: HandoverInput, recordMovement?: (tx: DatabaseAdapter, id: number, target: number | null) => Promise<void>, capture?: (tx: DatabaseAdapter, id: number) => Promise<void>): Promise<Handover> {
  const handoverId = await db.transaction(async (tx) => {
    // Unit saves acquire the unit row before photo locks. Match that order
    // before signature protection or handover-item foreign-key checks.
    const unitIds = [...new Set(input.items.map((item) => item.itemUnitId))].sort((a, b) => a - b)
    if (unitIds.length) {
      await tx.query(`SELECT id FROM item_units WHERE id IN (${unitIds.map(() => '?').join(', ')}) ORDER BY id FOR UPDATE`, unitIds)
    }
    await protectPhotoReferences(tx, [input.signatureRef])
    const result = await tx.query(
      `INSERT INTO handovers (project_id, handover_date, handed_over_by, received_by, notes, signature_ref)
       VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
      [
        input.projectId,
        input.handoverDate,
        input.handedOverBy,
        input.receivedBy,
        input.notes,
        input.signatureRef
      ]
    )
    const id = Number(result.rows[0].id)

    for (const item of input.items) {
      await tx.query(
        `INSERT INTO handover_items (handover_id, item_unit_id, condition, action, transfer_project_id)
         VALUES (?, ?, ?, ?, ?)`,
        [id, item.itemUnitId, item.condition, item.action, item.transferProjectId]
      )

      const unit = (await tx.queryOne(
        'SELECT item_id, serial_id, remarks, audit_date FROM item_units WHERE id = ?',
        [item.itemUnitId]
      )) as unknown as UnitSnapshotRow | null
      if (!unit) throw new Error(`Item unit ${item.itemUnitId} not found during handover`)

      // Audit date / remarks can be corrected in the handover table (e.g. after
      // an import). Use the edited value when supplied, otherwise keep the unit's
      // existing one. The condition flag is then appended to the resulting
      // remarks so a non-"Good" state stays visible on the unit itself.
      const baseRemarks = item.remarks !== undefined ? item.remarks : unit.remarks
      const remarks = appendCondition(baseRemarks, item.condition, input.handoverDate)
      const auditDate = item.auditDate !== undefined ? item.auditDate : unit.audit_date
      // Serial can be filled in during the handover (e.g. giving a no-serial
      // unit an ID). A duplicate serial trips the unique index and aborts the
      // whole handover — surfaced to the operator when they hit Complete.
      const serialId = item.serialId !== undefined ? item.serialId : unit.serial_id

      const target = item.action === HANDOVER_ACTIONS.transfer ? item.transferProjectId : null
      if (recordMovement) await recordMovement(tx, item.itemUnitId, target)
      if (item.action === HANDOVER_ACTIONS.return) {
        await tx.query(
          `UPDATE item_units SET assigned_project_id = NULL, status = 'Available', serial_id = ?, remarks = ?, audit_date = ? WHERE id = ?`,
          [serialId, remarks, auditDate, item.itemUnitId]
        )
      } else if (item.action === HANDOVER_ACTIONS.retire) {
        // Remember which site the unit was written off at — input.projectId is
        // the project being closed out in this handover.
        await tx.query(
          `UPDATE item_units
           SET assigned_project_id = NULL, status = 'Retired-Damaged',
               retired_from_project_id = ?, serial_id = ?, remarks = ?, audit_date = ?
           WHERE id = ?`,
          [input.projectId, serialId, remarks, auditDate, item.itemUnitId]
        )
      } else if (item.action === HANDOVER_ACTIONS.transfer) {
        if (!item.transferProjectId) {
          throw new Error(`Transfer action for unit ${item.itemUnitId} is missing a destination project`)
        }
        await tx.query(
          `UPDATE item_units SET assigned_project_id = ?, status = 'In Use', serial_id = ?, remarks = ?, audit_date = ? WHERE id = ?`,
          [item.transferProjectId, serialId, remarks, auditDate, item.itemUnitId]
        )
        await tx.query(
          `INSERT INTO transfers (date, item_id, serial_id, qty, from_project_id, to_project_id, transferred_by, authorized_by, notes, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            input.handoverDate,
            unit.item_id,
            serialId,
            1,
            input.projectId,
            item.transferProjectId,
            input.handedOverBy,
            input.receivedBy,
            'Handover transfer',
            'Completed'
          ]
        )
      } else {
        throw new Error(`Unknown handover action "${item.action}" for unit ${item.itemUnitId}`)
      }
    }

    // The whole point of the close-out: the site is done. Marked inside the same
    // transaction so a unit can never be left deployed to a completed project.
    await tx.query(`UPDATE projects SET status = 'completed' WHERE id = ?`, [input.projectId])

    await capture?.(tx, id)
    return id
  })

  const handover = await getHandoverById(db, handoverId)
  if (!handover) throw new Error(`Handover ${handoverId} not found after creation`)
  return handover
}
