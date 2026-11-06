import { addKitReviews } from './kitReviews'
import { addReminderRecords } from './reminderRecords'
import { addBillOriginals } from './billOriginals'
import { addValuableKits } from './valuableKits'
import { addMaintenance } from './maintenance'
import { addBillContext } from './billContext'
import { addHandoverEvidence } from './handoverEvidence'
import { addUnitProjectHistory } from './unitProjectHistory'
import { protectPrivateInventory } from './privateInventoryPolicy'
import type { DatabaseAdapter } from '../adapter'
import { applySchema } from '../schema'

export interface Migration {
  version: number
  name: string
  up: (db: DatabaseAdapter) => Promise<void>
}

export const migrations: Migration[] = [
  {
    version: 1,
    name: 'initial schema',
    up: async (db) => {
      await db.exec(`
        CREATE TABLE IF NOT EXISTS projects (
          id                INTEGER PRIMARY KEY AUTOINCREMENT,
          name              TEXT NOT NULL UNIQUE,
          location          TEXT,
          updated_by        TEXT,
          last_updated_date TEXT,
          status            TEXT NOT NULL DEFAULT 'active'
                              CHECK (status IN ('active', 'completed'))
        );

        CREATE TABLE IF NOT EXISTS items (
          id            INTEGER PRIMARY KEY AUTOINCREMENT,
          category      TEXT NOT NULL,
          name          TEXT NOT NULL,
          initial_stock INTEGER NOT NULL DEFAULT 0,
          UNIQUE (category, name)
        );

        CREATE TABLE IF NOT EXISTS item_units (
          id                  INTEGER PRIMARY KEY AUTOINCREMENT,
          item_id             INTEGER NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
          serial_id           TEXT,
          assigned_project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
          audit_date          TEXT,
          remarks             TEXT,
          status              TEXT NOT NULL DEFAULT 'Available'
                                CHECK (status IN ('In Use', 'Available', 'Retired-Damaged')),
          photo_evidence_ref  TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_item_units_item_id ON item_units(item_id);
        CREATE INDEX IF NOT EXISTS idx_item_units_project_id ON item_units(assigned_project_id);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_item_units_serial_id ON item_units(serial_id)
          WHERE serial_id IS NOT NULL;

        CREATE TABLE IF NOT EXISTS transfers (
          id              INTEGER PRIMARY KEY AUTOINCREMENT,
          date            TEXT NOT NULL,
          item_id         INTEGER NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
          serial_id       TEXT,
          qty             INTEGER NOT NULL DEFAULT 1,
          from_project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
          to_project_id   INTEGER REFERENCES projects(id) ON DELETE SET NULL,
          transferred_by  TEXT,
          authorized_by   TEXT,
          notes           TEXT,
          status          TEXT NOT NULL DEFAULT 'Recorded'
        );
        CREATE INDEX IF NOT EXISTS idx_transfers_item_id ON transfers(item_id);
        CREATE INDEX IF NOT EXISTS idx_transfers_from_project ON transfers(from_project_id);
        CREATE INDEX IF NOT EXISTS idx_transfers_to_project ON transfers(to_project_id);

        CREATE TABLE IF NOT EXISTS handovers (
          id             INTEGER PRIMARY KEY AUTOINCREMENT,
          project_id     INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
          handover_date  TEXT NOT NULL,
          handed_over_by TEXT,
          received_by    TEXT,
          notes          TEXT,
          signature_ref  TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_handovers_project_id ON handovers(project_id);
      `)
    }
  },
  {
    version: 2,
    name: 'reconcile legacy PostgreSQL baseline',
    // schema.ts is the frozen released PostgreSQL bootstrap. Future changes
    // append migrations here; do not change the historical SQLite entry above.
    up: applySchema
  },
  {
    version: 3,
    name: 'reserve photo deletion before private object cleanup',
    up: async (db) => {
      await db.exec(`
        CREATE TABLE photo_object_deletions (
          reference TEXT PRIMARY KEY,
          requested_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        ALTER TABLE photo_object_deletions ENABLE ROW LEVEL SECURITY;
        REVOKE ALL ON photo_object_deletions FROM PUBLIC, anon, authenticated;
      `)
    }
  },
  {
    version: 4,
    name: 'add private vehicle register',
    up: async (db) => {
      await db.exec(`
        CREATE TABLE vehicles (
          id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
          registration_number TEXT NOT NULL CHECK (length(btrim(registration_number)) > 0),
          vehicle_type TEXT NOT NULL CHECK (length(btrim(vehicle_type)) > 0),
          owner TEXT NOT NULL CHECK (length(btrim(owner)) > 0)
        );
        ALTER TABLE vehicles ENABLE ROW LEVEL SECURITY;
        REVOKE ALL ON vehicles FROM PUBLIC, anon, authenticated;
        REVOKE ALL ON SEQUENCE vehicles_id_seq FROM PUBLIC, anon, authenticated;
      `)
    }
  },
  {
    version: 5,
    name: 'private vehicle movements and revision guard',
    up: async (db) => {
      await db.exec(`
        ALTER TABLE vehicles ADD COLUMN movement_revision INTEGER NOT NULL DEFAULT 0;
        CREATE TABLE vehicle_movements (
          id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
          vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
          request_id TEXT NOT NULL,
          request_payload JSONB NOT NULL,
          from_project_id INTEGER REFERENCES projects(id) ON DELETE RESTRICT,
          to_project_id INTEGER REFERENCES projects(id) ON DELETE RESTRICT,
          event_date TEXT,
          event_order INTEGER NOT NULL CHECK (event_order > 0),
          odometer_km TEXT NOT NULL,
          assigned_by JSONB NOT NULL,
          reason TEXT NOT NULL,
          entry_actor TEXT NOT NULL,
          entry_time TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE (vehicle_id, request_id)
        );
        CREATE INDEX vehicle_movements_vehicle ON vehicle_movements(vehicle_id, id);
        CREATE INDEX vehicle_movements_from ON vehicle_movements(from_project_id);
        CREATE INDEX vehicle_movements_to ON vehicle_movements(to_project_id);
        CREATE TABLE vehicle_movement_corrections (
          id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
          vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
          movement_id INTEGER NOT NULL REFERENCES vehicle_movements(id) ON DELETE RESTRICT,
          request_id TEXT NOT NULL,
          request_payload JSONB NOT NULL,
          replacement JSONB,
          reason TEXT NOT NULL CHECK (length(btrim(reason)) > 0),
          entry_actor TEXT NOT NULL,
          entry_time TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE (vehicle_id, request_id)
        );
        CREATE INDEX vehicle_corrections_movement ON vehicle_movement_corrections(movement_id);
        ALTER TABLE vehicle_movement_corrections ENABLE ROW LEVEL SECURITY;
        REVOKE ALL ON vehicle_movement_corrections FROM PUBLIC, anon, authenticated;
        REVOKE ALL ON SEQUENCE vehicle_movement_corrections_id_seq FROM PUBLIC, anon, authenticated;
        ALTER TABLE vehicle_movements ENABLE ROW LEVEL SECURITY;
        REVOKE ALL ON vehicle_movements FROM PUBLIC, anon, authenticated;
        REVOKE ALL ON SEQUENCE vehicle_movements_id_seq FROM PUBLIC, anon, authenticated;
      `)
    }
  },
  { version: 6, name: 'restrict inventory to trusted service roles', up: protectPrivateInventory },
  { version: 7, name: 'private unit project stays and operation receipts', up: addUnitProjectHistory },
  { version: 8, name: 'immutable private completed handover evidence', up: addHandoverEvidence },
  { version: 9, name: 'private vehicle maintenance bills and audit history', up: addMaintenance },
  { version: 10, name: 'immutable private bill originals and owned cleanup journal', up: addBillOriginals },
  { version: 11, name: 'private audited historical bill context', up: addBillContext },
  { version: 12, name: 'private valuable unit checks and review holds', up: addValuableKits },
  { version: 13, name: 'private vehicle deadlines and reminder authority', up: addReminderRecords },
  { version: 14, name: 'immutable private kit review releases and check corrections', up: addKitReviews }
]
