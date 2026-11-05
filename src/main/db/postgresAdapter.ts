import { Pool, type PoolClient } from 'pg'
import type { DatabaseAdapter, QueryResult } from './adapter'

function convertPlaceholders(sql: string): string {
  let index = 0
  return sql.replace(/\?/g, () => `$${++index}`)
}

// Runs queries against a single bound pg client — the adapter handed to a
// `transaction()` callback. Crucially this is a SEPARATE object from the
// pool-backed PostgresAdapter, so an open transaction never reroutes unrelated
// concurrent queries (e.g. a dashboard refresh firing in parallel) onto its
// connection. Nested transaction() calls reuse the same client rather than
// issuing a second BEGIN.
class TransactionAdapter implements DatabaseAdapter {
  constructor(private client: PoolClient) {}

  async query(sql: string, params: unknown[] = []): Promise<QueryResult> {
    const result = await this.client.query(convertPlaceholders(sql), params)
    const rows = (result.rows ?? []) as Record<string, unknown>[]
    const lastInsertRowid = rows.length > 0 && 'id' in rows[0] ? Number(rows[0].id) : 0
    return { rows, rowCount: Number(result.rowCount ?? 0), lastInsertRowid }
  }

  async queryOne(sql: string, params: unknown[] = []): Promise<Record<string, unknown> | null> {
    const result = await this.client.query(convertPlaceholders(sql), params)
    return (result.rows[0] as Record<string, unknown>) ?? null
  }

  async exec(sql: string): Promise<void> {
    await this.client.query(sql)
  }

  // Already inside a transaction — just run the callback on the same client.
  async transaction<T>(fn: (adapter: DatabaseAdapter) => Promise<T>): Promise<T> {
    return fn(this)
  }

  async close(): Promise<void> {
    // The pool owns the client's lifecycle; nothing to close here.
  }
}

export class PostgresAdapter implements DatabaseAdapter {
  private pool: Pool
  private readonly schema?: string

  constructor(connectionString: string, options: { schema?: string; maxConnections?: number } = {}) {
    if (options.schema !== undefined && !/^[a-z_][a-z0-9_]*$/.test(options.schema)) {
      throw new Error('Database schema must be a single identifier.')
    }
    this.schema = options.schema
    this.pool = new Pool({
      connectionString,
      max: options.maxConnections ?? 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000
    })
  }

  async query(sql: string, params: unknown[] = []): Promise<QueryResult> {
    if (this.schema) return this.transaction((tx) => tx.query(sql, params))
    const client = await this.pool.connect()
    try {
      const result = await client.query(convertPlaceholders(sql), params)
      const rows = (result.rows ?? []) as Record<string, unknown>[]
      const lastInsertRowid = rows.length > 0 && 'id' in rows[0] ? Number(rows[0].id) : 0
      return { rows, rowCount: Number(result.rowCount ?? 0), lastInsertRowid }
    } finally {
      client.release()
    }
  }

  async queryOne(sql: string, params: unknown[] = []): Promise<Record<string, unknown> | null> {
    if (this.schema) return this.transaction((tx) => tx.queryOne(sql, params))
    const client = await this.pool.connect()
    try {
      const result = await client.query(convertPlaceholders(sql), params)
      return (result.rows[0] as Record<string, unknown>) ?? null
    } finally {
      client.release()
    }
  }

  async exec(sql: string): Promise<void> {
    if (this.schema) return this.transaction((tx) => tx.exec(sql))
    const client = await this.pool.connect()
    try {
      await client.query(sql)
    } finally {
      client.release()
    }
  }

  async transaction<T>(fn: (adapter: DatabaseAdapter) => Promise<T>): Promise<T> {
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      // A startup search_path creates a separate Supavisor pool for every test schema.
      // Transaction-local scope reuses connections and cannot leak to another client.
      if (this.schema) await client.query("SELECT pg_catalog.set_config('search_path', $1, true)", [this.schema])
      const tx = new TransactionAdapter(client)
      const result = await fn(tx)
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  }

  async close(): Promise<void> {
    await this.pool.end()
  }
}
