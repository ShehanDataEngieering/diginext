# CLAUDE.md — Diginext Inventory Manager

Read [AGENTS.md](AGENTS.md) for the project's architecture constraints, [README.md](README.md) for current setup, and [GLOSSARY.md](GLOSSARY.md) for domain vocabulary. Historical setup and built/pending descriptions may lag the code; the current application uses Supabase Auth, PostgreSQL and Storage.

Read [docs/specs/README.md](docs/specs/README.md) for the new requirements, [docs/specs/testing-strategy.md](docs/specs/testing-strategy.md) for end-to-end/TDD/mutation expectations, and [docs/review-context.md](docs/review-context.md) for open defects. Do not describe planned features or review fixes as already implemented.

## Architecture constraints

- The renderer has no direct Node, filesystem or database access. Renderer-to-main operations go through `window.api`.
- Adding an IPC operation requires the channel/types in `src/shared/ipc.ts`, main handler in `src/main/ipc/dataHandlers.ts`, preload method in `src/preload/index.ts`, and declaration in `src/preload/electron-api.d.ts`.
- Register protected operations through `handleProtected` in data handlers. Desktop authority is bound to the registered main frame/document and revalidated against Supabase; clear it before provider sign-out through the shared renderer helper. Keep account management available to all verified staff. Expose only the typed preload API, never a generic process/IPC bridge.
- Shared contracts must not import Electron, PostgreSQL or Node-only code. Database access is asynchronous in trusted Node code: the service owns dashboard, catalogue, projects, units, assignments, transfer history, photos, photo logs, vehicles, workbook reconciliation, handovers and account management. Main retains workbook file I/O and startup configuration. The adapter rewrites `?` placeholders to PostgreSQL parameters. Renderer code never accesses either database path directly.
- Preserve historical migrations. Append new versioned migrations; never edit or delete released entries. PostgreSQL startup applies pending versions transactionally; version 2 reconciles the frozen legacy `schema.ts` baseline. Append later changes to the migration list and verify upgrades using [the migration checks](docs/implementation/ticket-02-evidence.md).
- `dialog.showSaveDialog` is banned because it freezes WSLg. Exports use the fixed Documents folder. Browse inputs remain allowed on native Windows; gate them by platform if WSLg needs it.
- Extract dropped-file paths only through `window.api.photos.pathForFile(file)` and preload's `webUtils.getPathForFile`.
- Photo references are opaque Storage object names. Main reads selected files and forwards permitted image content through authenticated HTTP; private object I/O and reference protection belong to the service. Workbook builders run behind service authentication and use the authorized private photo store. Use managed operations instead of constructing paths.
- Keep real `.env` credentials out of commits. Privileged installer configuration remains an open release blocker; desktop IPC authorization does not remove those packaged credentials.
- Runtime configuration uses `.env.development.local` for development and `.env.production.local` for production; packaging copies the latter to its runtime resource. Keep renderer configuration limited to the public URL/key. Preserve the development target and missing-key guards.
- Migrated operations use authenticated HTTP through main/preload, with no direct-database fallback. Forward only the verified staff token. Keep the service free of Electron dependencies and preserve independent server-side verification. See [service architecture](docs/architecture/trusted-inventory-service.md). Account actions use service-held Auth admin credentials; Ticket 09 still owns private desktop startup settings and packaging removal.

## Verification and delivery

Use the scripts documented in README. Type checking and the bundle build must pass before a commit. The offline parser, sample round-trip and targeted sample mutations do not need live services. Database/Auth/Storage integration scripts need disposable credentials and target guards before any destructive setup; do not run them against production.

Feature implementation uses one failing behaviour test followed by the smallest complete working slice. Prefer end-to-end journeys and public application operations; mutation-test the critical rules as specified. Tests must verify outcomes rather than private implementation details.

Use `feat/<milestone-name>` branches. Do not merge into or push `master` mid-feature. Preserve unrelated user changes and do not commit or publish without the requested scope.

The Electron app needs native app testing; a renderer-only browser preview does not validate the desktop integration. DMG packaging requires macOS.
