import type { IncomingMessage } from 'node:http'

export class RequestError extends Error {
  constructor(message: string, readonly status = 400) { super(message) }
}

export async function readJson(request: IncomingMessage, maximumBytes = 64 * 1024): Promise<unknown> {
  if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new RequestError('Send inventory details as JSON.', 415)
  }
  const chunks: Buffer[] = []
  let length = 0
  for await (const chunk of request) {
    const buffer = Buffer.from(chunk)
    length += buffer.length
    if (length > maximumBytes) throw new RequestError('Inventory request is too large.', 413)
    chunks.push(buffer)
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch {
    throw new RequestError('Inventory details must contain valid JSON.')
  }
}

export function readQueryId(value: string | null): number {
  const result = value && /^\d+$/.test(value) ? Number(value) : NaN
  if (!Number.isSafeInteger(result) || result <= 0) throw new RequestError('Inventory filters require valid numeric item and project IDs.')
  return result
}
