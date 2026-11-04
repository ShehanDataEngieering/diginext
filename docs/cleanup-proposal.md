# Approved cleanup record

Status: **approved and applied**, 4 November 2026. The user explicitly selected “Apply the listed cleanup” after reviewing this exact set.

This list comes from the review on ubuntu-dev:
<t3-thread://v2/6cac5888-9bd0-4539-8d92-e9c37d4d6a0d/7d8428c9-24bf-46f7-b2d4-af12d1ccaf2d>

The user had instructed that thread to discuss removals before deleting them. This list was prepared and independently checked here before requesting the approval recorded above.

All 30 files were tracked and present locally, with a combined size of **30,808,562 bytes (30.8 MB)**. Before deletion, every file was checked against the reviewed Git revision, and the six workbook duplicates and duplicate PNG were compared byte for byte against the retained copies below. Runtime imports and script/document references were searched.

## Exact removed set

| File | Reason / retained copy |
| --- | --- |
| `Master_Inventory final (1).xlsx` | Byte-identical duplicate; keep `files/Master_Inventory final (2).xlsx`. |
| `Inventory - At North Copenhagen (1) (1).xlsx` | Byte-identical duplicate; keep `files/Inventory - At North Copenhagen (1) (3).xlsx`. |
| `Inventory - At North Copenhagen (1) (2).xlsx` | Byte-identical duplicate; keep `files/Inventory - At North Copenhagen (1) (3).xlsx`. |
| `Inventory - GVX 03 - Gävle (1) (1).xlsx` | Byte-identical duplicate; keep `files/Inventory - GVX 03 - Gävle (1) (3).xlsx`. |
| `Inventory - GVX 03 - Gävle (1) (2).xlsx` | Byte-identical duplicate; keep `files/Inventory - GVX 03 - Gävle (1) (3).xlsx`. |
| `orginal.xlsx` | Byte-identical duplicate; keep `files/Inventory - GVX 03 - Gävle (1) (3).xlsx`. |
| `assets/logo.png` | Byte-identical duplicate; keep `src/renderer/src/assets/diginext-logo.png`. |
| `assets/logo.jfif` | Unused image sources. |
| `New Text Document.txt` | Empty or scratch files. |
| `d.txt` | Empty or scratch files. |
| `shehan_job_search_chats_export.json` | Unrelated personal chat exports. |
| `shehan_job_search_chats_export.md` | Unrelated personal chat exports. |
| `files/db.key.insecure-dev-only` | Legacy development key. |
| `dummy-import.xlsx` | Generated sample (generator retained). |
| `src/main/db/backup.ts` | Unused SQLite runtime and import modules. |
| `src/main/db/migrateData.ts` | Unused SQLite runtime and import modules. |
| `src/main/db/migrateToPostgres.ts` | Unused SQLite runtime and import modules. |
| `src/main/db/sqliteAdapter.ts` | Unused SQLite runtime and import modules. |
| `src/main/security/encryptionKey.ts` | Unused SQLite runtime and import modules. |
| `migrateToPostgres.js` | Obsolete standalone migration and connection scripts. |
| `migrateToSupabase.js` | Obsolete standalone migration and connection scripts. |
| `simpleMigrationGuide.js` | Obsolete standalone migration and connection scripts. |
| `testPostgresConnection.ts` | Obsolete standalone migration and connection scripts. |
| `DB_MIGRATION.md` | Superseded migration/setup notes. |
| `MIGRATION_TO_SUPABASE.md` | Superseded migration/setup notes. |
| `SUPABASE_CONFIG.md` | Superseded migration/setup notes. |
| `SUPABASE_SESSION_POOLER.md` | Superseded migration/setup notes. |
| `src/renderer/src/components/ui/badge.tsx` | Unreferenced UI components. |
| `src/renderer/src/components/ui/card.tsx` | Unreferenced UI components. |
| `src/renderer/src/components/ui/tabs.tsx` | Unreferenced UI components. |

## Associated changes applied

- Retired the obsolete `migrate:postgres` command and unused SQLite `dbPath` helper/imports. Preserved active PostgreSQL code, schema and historical migrations.
- Removed the unused Radix Tabs dependency after confirming its sole caller was in the removal set.
- Refreshed README, concise assistant guidance, environment types and the legacy backup-type comment for the actual application. Preserved the user-provided `AGENTS.md` and the architecture constraints.
- Ignored regenerated `dummy-import.xlsx` and local development-key artifacts. Retained and repaired the sample generator's missing headers, format metadata, metadata visibility and incorrect summary counts.
- Added offline sample round-trip checks and a targeted mutation runner, plus package commands for type checking, sample checks and scoped mutations.
- Left the pre-existing `.env.example` deletion as found.

## Files and work preserved

- Retained duplicates named in the table, all other unique workbooks and CSV data, parser/integration fixtures and diagnostic scripts.
- The client PDF in `output/pdf/diginext-client-work-summary.pdf` and all existing proposal, research or invoice documents.
- The existing Transfer Log search change, user-provided `AGENTS.md`, and the new requirements/glossary/testing documents.
- Historical schema migrations and active PostgreSQL/Auth/Storage code.
- Local production configuration; this cleanup does not connect to or modify the database, users, stored photos or email.

## Verification

- `npm run typecheck`: passed after removing the legacy modules; it failed on those modules before cleanup.
- `npm run build`: passed.
- `npm run test:parse`: 13 passed, 0 failed.
- `npm run test:sample`: 2 passed, 0 failed, through the real CLI, generated workbook and import parser.
- TDD evidence: the first round-trip test failed because the original generator produced an unparseable workbook; after its repair it passed. A second test then failed because metadata remained visible; setting the metadata sheet hidden made it pass.
- `npm run test:mutation:sample`: all 6 hand-seeded regressions were killed, with no survivors, invalid mutants or timeouts. See the [scoped report](../output/testing/sample-mutation-report.json). This covers the sample generator's output contract, not the whole application or planned vehicle/mobile features.
- Retained duplicates, historical migrations, document links, whitespace and remaining references were checked independently.
- Service-backed database/Auth/Storage/email tests and native desktop/mobile UI tests were not run; no production data or live services were changed.

These are local results, independent of the earlier remote review. The security and application findings in [review-context.md](review-context.md) remain open after file removal. All work is uncommitted on `feat/new-requirements`.
