import { prepareHandoverEvidence, validateHandoverPhotos } from './handoverEvidence'
import type { PhotoStore } from './photoStore'
import type { IncomingMessage } from 'node:http'
import { createHandover, getHandoversByProject, listHandovers } from '../main/db/repositories/handovers'
import { appendUnitMovement, resolveUnitPerson } from './unitStayOperations'
import { unitOperation } from './unitOperation'
import type { UserManagementConfig } from './userManagement'
import type { ServiceOperation } from './operation'
import { readHandoverInput } from './handoverRequest'
import { readQueryId, RequestError } from './request'

export async function resolveHandoverOperation(request: IncomingMessage, provider?: UserManagementConfig, now: () => number = Date.now, photos?: PhotoStore): Promise<ServiceOperation | null> {
  const [path, rawQuery = ''] = (request.url ?? '/').split('?')
  if (path !== '/v1/handovers') return null
  if (request.method === 'GET') {
    return { kind: 'handovers.list', successStatus: 200, execute: (db) => {
      const query = new URLSearchParams(rawQuery)
      return query.has('projectId') ? getHandoversByProject(db, readQueryId(query.get('projectId'))) : listHandovers(db)
    } }
  }
  if (request.method === 'POST') {
    return { kind: 'handovers.create', successStatus: 201, execute: async (db, actor) => {
      const input = await readHandoverInput(request)
      const batch = input.movement
      if (!batch || input.handoverDate !== batch.eventDate) throw new RequestError('Enter actual handover event date, event order and Assigned By.')
      try { return await unitOperation(db, 'handovers.create', batch.requestId, input, async (tx, prepared) => {
        const { person, verifiedReferences } = prepared
        const { rows } = await tx.query("SELECT id FROM item_units WHERE assigned_project_id = ? AND status <> 'Retired-Damaged' ORDER BY id FOR UPDATE", [input.projectId])
        const ids = rows.map((row) => Number(row.id))
        if (ids.length !== input.items.length || new Set(input.items.map((i) => i.itemUnitId)).size !== ids.length ||
            !input.items.every((i) => ids.includes(i.itemUnitId)) || batch.sources.length !== ids.length || !ids.every((id) => batch.sources.some((s) => s.unitId === id))) throw new RequestError('Project units changed. Refresh the closeout before saving.', 409)
        const capture = await prepareHandoverEvidence(tx, input, verifiedReferences)
        return createHandover(tx, input, async (operationTx, id, target) => {
          const source = batch.sources.find((s) => s.unitId === id)!
          if (source.fromProjectId !== input.projectId) throw new RequestError('Project units changed. Refresh the closeout before saving.', 409)
          await appendUnitMovement(operationTx, id, target, { ...batch, ...source }, actor, person, now)
        }, capture)
      }, { prepare: async () => ({ person: await resolveUnitPerson(batch.assignedBy, provider),
        verifiedReferences: await validateHandoverPhotos(db, input, photos) }) }) } catch (error) {
        if (error && typeof error === 'object' && 'code' in error) {
          if (error.code === '23505' && 'constraint' in error && error.constraint === 'idx_item_units_serial_id') {
            throw new RequestError('A duplicate Serial/ID was entered. Refresh the unit list and try again.', 409)
          }
          if (error.code === '23503') throw new RequestError('A selected project or unit has changed. Refresh the handover and try again.', 409)
        }
        throw error
      }
    } }
  }
  return null
}
