import type { DatabaseAdapter } from '../adapter'
import { migrations } from './index'

/** Upgrade the released PostgreSQL baseline; version 1's SQLite SQL is historical. */
export async function upgradePostgresDatabase(db: DatabaseAdapter): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext(current_database()), hashtext(current_schema() || ?))', [':diginext:migrations'])
    await tx.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT NOW()
    )`)
    const applied = new Set((await tx.query('SELECT version FROM schema_migrations')).rows.map((row) => Number(row.version)))
    for (const migration of migrations.filter((entry) => entry.version >= 2)) {
      if (applied.has(migration.version)) continue
      await migration.up(tx)
      await tx.query('INSERT INTO schema_migrations (version, name) VALUES (?, ?)', [migration.version, migration.name])
    }
  })
}
