import type { IncomingMessage } from 'node:http'
import type { DatabaseAdapter } from '../main/db/adapter'
import { getDashboardRollup } from '../main/db/repositories/dashboard'
import { createItem, deleteItem, listItems, updateItem } from '../main/db/repositories/items'
import { createProject, listProjects, updateProject } from '../main/db/repositories/projects'
import { listItemUnits } from '../main/db/repositories/itemUnits'
import { getTransfersByProject, listTransfers } from '../main/db/repositories/transfers'
import { readItemInput, readProjectInput, readProjectStatus } from './catalogueRequest'
import { readMoveInput, readUnitFilter, readUnitInput } from './unitRequest'
import { removeItemUnit, saveItemUnit } from './itemUnitOperations'
import { readQueryId, RequestError } from './request'
import { createUnitWithHistory, moveUnitsWithHistory, changeProjectStatusWithHistory } from './unitStayOperations'
import type { UserManagementConfig } from './userManagement'
import type { ServiceOperation } from './operation'

type OperationKind = 'dashboard.read' | 'items.list' | 'items.create' | 'items.update' | 'items.delete' |
  'projects.list' | 'projects.create' | 'projects.update' | 'projects.status' |
  'units.list' | 'units.create' | 'units.update' | 'units.delete' | 'units.move' | 'transfers.list'

function inventoryFailure(kind: OperationKind, error: unknown): unknown {
  if (!(error instanceof Error) || error instanceof RequestError) return error
  const code = 'code' in error ? error.code : undefined
  if (code === '23505' && (kind === 'items.create' || kind === 'items.update')) {
    return new RequestError('An item type with this category and name already exists.', 409)
  }
  if (code === '23505' && (kind === 'projects.create' || kind === 'projects.update')) {
    return new RequestError('A project with this name already exists.', 409)
  }
  if (code === '23503' && kind === 'items.delete') {
    return new RequestError('This item type has recorded units or history and cannot be deleted.', 409)
  }
  if (kind === 'items.update' && /^Item \d+ not found$/.test(error.message)) {
    return new RequestError('Item not found. Refresh the catalogue and try again.', 404)
  }
  if ((kind === 'projects.update' || kind === 'projects.status') && /^Project \d+ not found$/.test(error.message)) {
    return new RequestError('Project not found. Refresh the project list and try again.', 404)
  }
  if ((kind === 'units.create' || kind === 'units.update') && code === '23505' && 'constraint' in error && error.constraint === 'idx_item_units_serial_id') {
    return new RequestError('A unit with this Serial/ID already exists.', 409)
  }
  if ((kind === 'units.create' || kind === 'units.update') && code === '23503') {
    return new RequestError('The selected item or project no longer exists. Refresh and try again.', 409)
  }
  if (kind === 'units.move' && /^Item unit \d+ not found$/.test(error.message)) {
    return new RequestError('An item unit was not found. Refresh the unit list and try again.', 404)
  }
  if (kind === 'units.move' && code === '23503') {
    return new RequestError('The destination project no longer exists. Refresh and try again.', 409)
  }
  return error
}

function operation(kind: OperationKind, successStatus: 200 | 201, run: (db: DatabaseAdapter, actor: string) => Promise<unknown>): ServiceOperation {
  return { kind, successStatus, execute: async (db, actor) => {
    try { return await run(db, actor) } catch (error) { throw inventoryFailure(kind, error) }
  } }
}

/** Parse bounded requests without persistence; execution is available only after authentication. */
export async function resolveInventoryOperation(request: IncomingMessage, provider?: UserManagementConfig, now: () => number = Date.now): Promise<ServiceOperation | null> {
  const raw = request.url ?? '/'
  const separator = raw.indexOf('?')
  const path = separator < 0 ? raw : raw.slice(0, separator)
  const query = new URLSearchParams(separator < 0 ? '' : raw.slice(separator + 1))
  const method = request.method
  if (method === 'GET' && path === '/v1/dashboard') return operation('dashboard.read', 200, getDashboardRollup)
  if (method === 'GET' && path === '/v1/items') return operation('items.list', 200, listItems)
  if (method === 'POST' && path === '/v1/items') {
    const input = await readItemInput(request)
    return operation('items.create', 201, (db) => createItem(db, input))
  }
  const item = /^\/v1\/items\/([1-9]\d*)$/.exec(path)
  if (item && method === 'PUT') {
    const id = readQueryId(item[1])
    const input = await readItemInput(request)
    return operation('items.update', 200, (db) => db.transaction((tx) => updateItem(tx, id, input)))
  }
  if (item && method === 'DELETE') {
    const id = readQueryId(item[1])
    return operation('items.delete', 200, async (db) => { await deleteItem(db, id); return null })
  }
  if (method === 'GET' && path === '/v1/projects') return operation('projects.list', 200, listProjects)
  if (method === 'POST' && path === '/v1/projects') {
    const input = await readProjectInput(request)
    return operation('projects.create', 201, (db) => createProject(db, input))
  }
  const project = /^\/v1\/projects\/([1-9]\d*)$/.exec(path)
  if (project && method === 'PUT') {
    const id = readQueryId(project[1])
    const input = await readProjectInput(request)
    return operation('projects.update', 200, (db) => db.transaction((tx) => updateProject(tx, id, input)))
  }
  const projectStatus = /^\/v1\/projects\/([1-9]\d*)\/status$/.exec(path)
  if (projectStatus && method === 'PATCH') {
    const id = readQueryId(projectStatus[1])
    const input = await readProjectStatus(request)
    return operation('projects.status', 200, (db, actor) => changeProjectStatusWithHistory(db, id, input, actor, provider, now))
  }
  if (method === 'GET' && path === '/v1/item-units') {
    const filter = readUnitFilter(query)
    return operation('units.list', 200, (db) => listItemUnits(db, filter))
  }
  if (method === 'POST' && path === '/v1/item-units') {
    const input = await readUnitInput(request)
    return operation('units.create', 201, (db, actor) => createUnitWithHistory(db, input, actor, provider, now))
  }
  const unit = /^\/v1\/item-units\/([1-9]\d*)$/.exec(path)
  if (unit && method === 'PUT') {
    const id = readQueryId(unit[1])
    const input = await readUnitInput(request)
    return operation('units.update', 200, (db, actor) => saveItemUnit(db, id, input, actor, provider, now))
  }
  if (unit && method === 'DELETE') {
    const id = readQueryId(unit[1])
    return operation('units.delete', 200, (db) => removeItemUnit(db, id))
  }
  if (method === 'POST' && path === '/v1/item-units/move') {
    const input = await readMoveInput(request)
    return operation('units.move', 200, (db, actor) => moveUnitsWithHistory(db, input, actor, provider, now))
  }
  if (method === 'GET' && path === '/v1/transfers') {
    const projectId = query.has('projectId') ? readQueryId(query.get('projectId')) : undefined
    return operation('transfers.list', 200, (db) => projectId === undefined ? listTransfers(db) : getTransfersByProject(db, projectId))
  }
  return null
}
