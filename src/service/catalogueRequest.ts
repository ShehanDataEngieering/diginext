import type { IncomingMessage } from 'node:http'
import type { ItemInput, ProjectInput, ProjectStatusChangeInput } from '../shared/ipc'
import { readMovementBatch } from './unitRequest'
import { readJson, RequestError } from './request'

export async function readItemInput(request: IncomingMessage): Promise<ItemInput> {
  const input = await readJson(request)
  if (!input || typeof input !== 'object' || !('category' in input) || typeof input.category !== 'string' || !input.category.trim() ||
      !('name' in input) || typeof input.name !== 'string' || !input.name.trim() ||
      !('initialStock' in input) || typeof input.initialStock !== 'number' || !Number.isInteger(input.initialStock)) {
    throw new RequestError('An item requires a category, name and whole-number initial stock.')
  }
  return { category: input.category, name: input.name, initialStock: input.initialStock }
}

function nullableText(value: unknown): value is string | null { return value === null || typeof value === 'string' }

export async function readProjectInput(request: IncomingMessage): Promise<ProjectInput> {
  const input = await readJson(request)
  if (!input || typeof input !== 'object') throw new RequestError('Project details are required.')
  const fields = input as Record<string, unknown>
  if (typeof fields.name !== 'string' || !fields.name.trim() || !nullableText(fields.location) ||
      !nullableText(fields.updatedBy) || !nullableText(fields.lastUpdatedDate)) {
    throw new RequestError('A project requires a name and valid location, updater and date details.')
  }
  return { name: fields.name, location: fields.location, updatedBy: fields.updatedBy, lastUpdatedDate: fields.lastUpdatedDate }
}

export async function readProjectStatus(request: IncomingMessage): Promise<ProjectStatusChangeInput> {
  const input = await readJson(request)
  if (!input || typeof input !== 'object' || !('status' in input) || (input.status !== 'active' && input.status !== 'completed')) {
    throw new RequestError('Project status must be active or completed.')
  }
  return { status: input.status, ...(!('movement' in input) || input.movement === undefined ? {} : { movement: readMovementBatch(input.movement) }) }
}
