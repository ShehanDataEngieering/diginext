import type { IncomingMessage } from 'node:http'
import { createPhotoLogEntry, deletePhotoLogEntry, getPhotoLogEntryById, listPhotoLog, setPhotoLogProject } from '../main/db/repositories/photoLog'
import type { ServiceOperation } from './operation'
import type { PhotoStore } from './photoStore'
import { reservePhotoDeletion } from '../main/db/repositories/photoObjects'
import { readQueryId, RequestError } from './request'
import { decodePhotoReference, readPhotoLogInput, readPhotoProject, readPhotoUpload } from './photoRequest'

export async function resolvePhotoOperation(request: IncomingMessage, photos?: PhotoStore): Promise<ServiceOperation | null> {
  const path = request.url?.split('?')[0] ?? '/'
  const store = (): PhotoStore => {
    if (!photos) throw new Error('Photo storage is not configured.')
    return photos
  }
  if (request.method === 'POST' && path === '/v1/photos') {
    const upload = await readPhotoUpload(request)
    return { kind: 'photos.import', successStatus: 201, execute: () => store().upload(upload) }
  }
  const photo = /^\/v1\/photos\/([^/]+)$/.exec(path)
  if (request.method === 'GET' && photo) {
    const reference = decodePhotoReference(photo[1])
    return { kind: 'photos.read', successStatus: 200, execute: () => store().read(reference) }
  }
  if (request.method === 'DELETE' && photo) {
    const reference = decodePhotoReference(photo[1])
    return { kind: 'photos.delete', successStatus: 200, execute: async (db) => {
      if (!(await reservePhotoDeletion(db, reference))) throw new RequestError('This photo is still used by inventory or recorded evidence.', 409)
      await store().remove(reference)
      return null
    } }
  }
  if (request.method === 'GET' && path === '/v1/photo-log') {
    return { kind: 'photo-log.list', successStatus: 200, execute: listPhotoLog }
  }
  if (request.method === 'POST' && path === '/v1/photo-log') {
    const entry = await readPhotoLogInput(request)
    return { kind: 'photo-log.create', successStatus: 201, execute: (db) => createPhotoLogEntry(db, entry) }
  }
  const project = /^\/v1\/photo-log\/([1-9]\d*)\/project$/.exec(path)
  if (request.method === 'PATCH' && project) {
    const id = readQueryId(project[1])
    const projectId = await readPhotoProject(request)
    return { kind: 'photo-log.project', successStatus: 200, execute: (db) => db.transaction((tx) => setPhotoLogProject(tx, id, projectId)) }
  }
  const entry = /^\/v1\/photo-log\/([1-9]\d*)$/.exec(path)
  if (request.method === 'DELETE' && entry) {
    const id = readQueryId(entry[1])
    return { kind: 'photo-log.delete', successStatus: 200, execute: async (db) => {
      const reference = await db.transaction(async (tx) => {
        await tx.query('SELECT id FROM photo_log WHERE id = ? FOR UPDATE', [id])
        const previous = await getPhotoLogEntryById(tx, id)
        await deletePhotoLogEntry(tx, id)
        return previous?.photoEvidenceRef
      })
      // Preserve existing logical-delete semantics; object cleanup is best effort.
      if (reference) {
        try { if (await reservePhotoDeletion(db, reference)) await store().remove(reference) }
        catch { /* Retain a private orphan rather than undoing a committed delete. */ }
      }
      return null
    } }
  }
  return null
}
