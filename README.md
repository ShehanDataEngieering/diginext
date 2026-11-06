# Diginext Inventory Manager

An Electron desktop app for tracking shared equipment across construction and field project sites. Inventory is stored centrally in Supabase-hosted PostgreSQL; photos use the private Supabase Storage `photos` bucket.

The desktop includes Items, Item Units, Projects, a live dashboard, photo logs, transfers, handovers, Excel import/reconciliation and exports, Supabase email/password sign-in, sidebar sign-out, and Settings with user management. Local SQLite backups are no longer part of the runtime; backup IPC currently returns empty results or a not-supported error.

Vehicles appears above Settings. Staff can register a vehicle's registration number, type and owner, then assign, transfer or return it with actual event dates, explicit event order, displayed kilometres and Assigned By. Vehicle and project views show separate stays, Project Days and audited corrections. Vehicle detail now records SEK maintenance bills and shows VAT-inclusive year/lifetime totals with reasoned, audited corrections. Original image/PDF bill attachments are optional, stored privately and reopened without changing their bytes. Historical project context shows separate stays and VAT-inclusive stay/project totals, with explicit matching-stay selection and audited reselection after invalidation. Insurance/inspection records and separate reminder authority are checked-integrated locally with ordered migrations 1–13 and the bounded phone composition; see [Ticket 30 integration](docs/implementation/ticket-30-integration.md). The phone scanning website has a bounded local implementation using public staff sign-in and the authenticated service; actual phone acceptance remains pending. See [phone software scope and build requirements](docs/implementation/ticket-25-local-software.md). Valuable mobile evidence is checked-integrated as bounded local software: overview photos, component checks, recoverable retries and physical-return holds remain enforced by the service. Designated reviewers can explicitly release a specific hold as restored or accept it as-is with reason and condition; signed-in staff can append reasoned corrections while original facts remain available. See [checked review and correction evidence](docs/implementation/ticket-22-integration.md). Camera scans and refreshes read the selected unit rather than the full fleet. See [Ticket 26 integration](docs/implementation/ticket-26-integration.md). Actual target-phone/hosting acceptance and email delivery retain their separate gates in [docs/specs](docs/specs/README.md). Use [GLOSSARY.md](GLOSSARY.md) for domain terms. Open security and correctness findings are recorded in [docs/review-context.md](docs/review-context.md).

Equipment assignment forms, workbook imports and closeouts collect actual Event Date, Event Order and Assigned By. Unit and project history show separate visits and Stockholm Project Days, with audited corrections and explicit unknown legacy starts. Quantity-only equipment retains its manual workflow. See [Ticket 12 evidence](docs/implementation/ticket-12-evidence.md) for the current qualification state.

## Stack and boundaries

- Electron, React 19 and TypeScript, bundled with electron-vite.
- PostgreSQL through `pg`, accessed asynchronously in the trusted service.
- Supabase Auth and private Storage.
- Tailwind CSS and shadcn/ui.
- ExcelJS for styled exports; SheetJS for parsing and sample generation.

Renderer code calls `window.api` through preload; it does not access Node, files or the database directly. Shared domain and IPC contracts live in `src/shared/ipc.ts`. Keep all four IPC surfaces in sync when adding a call. Historical migrations are append-only; PostgreSQL startup now applies pending upgrades transactionally through a version ledger. See [migration behaviour and validation](docs/implementation/ticket-02-evidence.md). See [AGENTS.md](AGENTS.md) and [CLAUDE.md](CLAUDE.md) for contribution constraints.

Protected desktop IPC requires a verified staff session in the registered app window. Sign-out revokes that authority before provider logout; only the explicit typed preload API is exposed. See [authorization behaviour and checks](docs/implementation/ticket-03-evidence.md).

The dashboard, catalogue, units, projects, assignments, transfer history, photos, photo logs, vehicle register, workbook imports/exports and handovers now use an independently authenticated Node HTTP service. The [service architecture and local/hosting commands](docs/architecture/trusted-inventory-service.md) describe that boundary. Main retains local workbook file I/O and the fixed Documents export folder. Account management also uses this service. Desktop startup uses public configuration only; migrations and optional seeding run in the trusted service.

## Local development

Install dependencies with `npm install`. Desktop and service development select mode-specific git-ignored configuration:

- `.env.development.local` — used by `npm run dev` for both Electron and the renderer.
- `.env.production.local` — used for production builds/preview; only the four allowlisted public values below enter desktop resources. No environment file is packaged.

`npm run preview` rebuilds the production bundle first so it cannot reuse a stale development main process with production renderer assets.

The original `.env` is preserved as a legacy production copy and is no longer the app's default input. Development refuses incomplete settings, mismatched database/API projects or a known production target. An omitted development seed setting cannot inherit the production inventory path.

| Variable | Purpose |
| --- | --- |
| `DATABASE_TYPE` | Trusted service only; explicitly `postgres`. |
| `DIGINEXT_DEV_PROJECT_REF` | Development project identity, used to check database and API isolation. |
| `POSTGRES_CONNECTION_STRING` | Trusted service PostgreSQL connection; never a desktop requirement. |
| `SUPABASE_URL` | Public Auth project URL; service also uses it for Storage. |
| `SUPABASE_SERVICE_ROLE_KEY` | Trusted service only: private Storage/Auth admin key. The existing name accepts a new secret key or legacy service-role key. |
| `VITE_SUPABASE_URL` | Renderer Supabase project URL. |
| `VITE_SUPABASE_ANON_KEY` | Public renderer client key; the existing name accepts a publishable key or legacy anon key. |
| `DIGINEXT_SERVICE_URL` | Public service origin used by main. Development defaults to `http://127.0.0.1:3210`; production requires an explicit HTTPS origin. |
| `SEED_XLSX_PATH` | Optional initial inventory workbook; leave unset unless intentionally seeding an empty development database. |

Never commit real configuration. Only the selected public URL/key are defined in the renderer; server settings are not exported there. Trusted service startup applies migrations and can seed an empty development database; Electron never connects to PostgreSQL. Use a disposable development project for experimentation and tests.

Run `npm run service:dev` for the development backend, then `npm run dev` in a second terminal to start Electron. On the Omarchy setup, the existing X11 launch is `npm run dev -- -- --ozone-platform=x11`. The service development command loads only the development file. Hosted startup uses process settings; no service is deployed by these local scripts.

## Checks

These checks do not need a database or live Supabase calls:

```bash
npm run typecheck
npm run build
npm run service:build
npm run test:parse
npm run test:sample
npm run test:mutation:sample
npm run test:env
npm run test:mutation:env
```

The sample check runs the real generator and import parser in a temporary directory. The mutation check seeds six explicit regressions in temporary copies of the generator and writes its scoped report to `output/testing/sample-mutation-report.json`. It is not a mutation score for the whole application.

Service-backed tests now require an explicitly selected, guarded disposable configuration. Native Playwright/Electron journeys cover signed-in inventory and rejected saves, using separate profiles and owned PostgreSQL/Auth fixtures. See [disposable test setup, commands and recovery](docs/implementation/disposable-testing.md). Planned feature work follows [end-to-end testing, TDD and mutation testing](docs/specs/testing-strategy.md).

Ticket 30 checks are `test:service:reminders`, `test:desktop:reminders` and `test:mutation:reminders`. They use only the guarded disposable configuration and owned fixtures. Direct HTTP/native commands require the shared heavy lease; the mutation parent acquires it separately for each child and stays unlocked. Select a new absolute `DIGINEXT_REMINDER_REPORT_DIRECTORY`; an optional `DIGINEXT_REMINDER_PHASE=baseline` then `mutate` requires identical accepted inputs. The full freeze includes the separate website build config. `bash scripts/check-ticket30.sh` leases record-scope type checking, temporary desktop/service builds and offline checks; the bounded website has its separate public-only build. Actual ordered1–13 and shared phone/account boundaries are qualified in [Ticket30 evidence](docs/implementation/ticket-30-evidence.md). Ticket29 stays OPEN and [outbound reminder gates](docs/implementation/reminder-release-gates.md) remain; local qualification does not close phone/device/hosting or delivery acceptance.

The additional native authorization suite and scoped mutations are `test:desktop:authorization` and `test:mutation:authorization`; both require the disposable configuration and a native display, preferably `xvfb-run -a` on Linux. The mutation command first runs the unmodified authorization suite.

`test:service` checks direct authenticated HTTP and guarded executable startup. `test:desktop:service` covers the real dashboard service journey and failure/retry paths; `test:mutation:service` first runs its unmodified checks, then targeted regressions. These commands require the guarded disposable configuration; native/mutation commands also need a display. All test service listeners bind ephemeral loopback ports and use owned fixtures. Search checks are `test:desktop:search` and `test:mutation:search`.

`test:service:inventory` checks direct inventory HTTP authorization and persisted state. `test:desktop:inventory-service` runs native create/edit/delete, manual-unit, assignment/return, closeout and save-recovery journeys. `test:mutation:inventory-service` runs those baselines, executable startup and managed photo compatibility before its targeted regressions. Use the same guarded configuration and an isolated display.

`test:service:photos`, `test:desktop:photos` and `test:mutation:photos` cover private image content, photo logs, gallery order/cover, reference-aware cleanup, concurrent saves, workbook media and provider failures. The mutation command checks its native/HTTP baseline before its twenty-nine targeted regressions. Images stay as original bytes, with an 8 MiB upload limit and supported-format signature checks. Use the guarded configuration and an isolated native display.

`test:service:vehicles`, `test:desktop:vehicles` and `test:mutation:vehicles` cover the three-field vehicle register, selected details, persistence, authentication and failed-save/read recovery. Use the same guarded disposable configuration; native and mutation checks need an isolated display. These register checks do not qualify costs or deadlines. Vehicle stays use the separate Ticket 15 checks below. See [Ticket 14 evidence](docs/implementation/ticket-14-evidence.md).

`test:service:maintenance`, `test:desktop:maintenance` and `test:mutation:maintenance` cover vehicle-owned SEK bills, exact invoice totals, civil bill-date years, audited corrections, concurrent retries, authentication, failure recovery and private migration 9. The mutation parent locks each heavy child separately; do not wrap it in an outer lease. Use the approved absolute test configuration and isolated native tools. `DIGINEXT_MAINTENANCE_PHASE=baseline` then `mutate` requires identical technical inputs and the same fresh absolute `DIGINEXT_MAINTENANCE_REPORT_DIRECTORY`. See [Ticket 17 evidence](docs/implementation/ticket-17-evidence.md). Historical project-context selection/reselection uses the Ticket 19 checks below. Original attachments use the separate Ticket 18 checks below.

`test:service:bill-originals`, `test:desktop:bill-originals` and `test:mutation:bill-originals` cover optional original PDF/image evidence, Browse/drop through approved preload paths, exact private bytes, authorized isolated reopen, retained-form retry, immutable bill ownership, provider/rollback failures and private migration 10. Use the approved absolute test configuration and isolated Xvfb. The static mutation parent leases each child; never wrap it in an outer lock. `DIGINEXT_ORIGINAL_PHASE=baseline` then `mutate` requires identical technical inputs and the same fresh absolute `DIGINEXT_ORIGINAL_REPORT_DIRECTORY`. See [Ticket 18 evidence](docs/implementation/ticket-18-evidence.md). The corrected lost-acknowledgement recovery contract and fresh affected qualification are in [Ticket 18 recovery evidence](docs/implementation/ticket-18-recovery-evidence.md), with `test:mutation:bill-original-recovery` and `DIGINEXT_RECOVERY_PHASE=baseline` then `mutate` in one fresh absolute `DIGINEXT_RECOVERY_REPORT_DIRECTORY`.

`test:service:vehicle-stays`, `test:desktop:vehicle-stays` and `test:mutation:vehicle-stays` cover vehicle movements, Stockholm calendar days, exact displayed km, responsible-person snapshots, audited correction/void, unknown starts, incomplete totals, retries, conflicts and concurrent saves. Mutations require `DIGINEXT_TEST_HEAVY_LOCK` pointing to the shared lane lease; the runner acquires it separately for each test child. Select the approved disposable configuration explicitly, and put the native tools on PATH. See [Ticket 15 evidence](docs/implementation/ticket-15-evidence.md) for commands, scope and integration notes.

`test:service:unit-stays` and `test:desktop:unit-stays` cover equipment history through creation, editing, transfer, workbook reconciliation and closeout. `test:mutation:unit-stays` runs a frozen consolidated baseline and scoped critical mutants, locking each heavy child separately. It requires the approved disposable config and native tools; select a new owned output directory with `DIGINEXT_UNIT_REPORT_DIRECTORY`. The optional `DIGINEXT_UNIT_MUTATION_PHASE=baseline` then `mutate` split requires identical technical inputs and a completed baseline; it does not skip baseline acceptance. These checks do not deliver Ticket 13 historical handover snapshots.

`test:service:workbooks`, `test:desktop:workbooks` and `test:mutation:workbooks` cover authenticated workbook import, reconciliation, project append/blank exports, closeout and reopened handover reports. The native journeys use real file input/output, retained-form retry and current original photo bytes. Use the guarded disposable configuration and an isolated display; builds and profiles must stay separate from an open inspection app. See [Ticket 07 evidence and its recorded limitations](docs/implementation/ticket-07-evidence.md). Historical evidence snapshots are qualified separately by Ticket 13 below.

`test:service:handover-evidence`, `test:desktop:handover-evidence` and `test:mutation:handover-evidence` cover immutable completion capture, recorded identities after movement/cleanup, original ordered private media, entered facts, legacy disclosure, rollback/retry and cleanup races. Migration 8 gives its new tables explicit private ACL/RLS protection. The mutation parent leases every heavy child separately; never put an outer lock around it. Select the approved disposable config and isolated native tools as above. Use a fresh absolute `DIGINEXT_HANDOVER_REPORT_DIRECTORY` for consolidation. See [Ticket 13 evidence](docs/implementation/ticket-13-evidence.md).

`test:service:users`, `test:desktop:users` and `test:mutation:users` cover Settings account lifecycle, independent HTTP authentication, existing last-account protection and safe provider failures. Use the guarded disposable configuration and isolated display. The mutation parent acquires the shared heavy lease around each child; do not wrap the parent in another lock. See [Ticket 08 evidence](docs/implementation/ticket-08-evidence.md).

The workbook mutation entry point runs from its released immutable export, with explicit `DIGINEXT_WORKBOOK_FREEZE`, `DIGINEXT_WORKBOOK_INPUT_MAP_SHA256` and a new absolute `DIGINEXT_WORKBOOK_MUTATION_REPORT`, alongside the approved test configuration and fixture directory. It refuses the working root, verifies the full input map, runs the unmodified 13-case baseline once, and locks each heavy child separately under the shared local worktree protocol. Do not put an outer lock around that mutation command.

To generate a manual sample, run `node scripts/createDummyImport.cjs`. It writes the git-ignored `dummy-import.xlsx` in the project root. The sample project ID is synthetic, not reserved; import it only into a disposable test database.

`test:service:bill-context`, `test:desktop:bill-context` and `test:mutation:bill-context` cover historical stay context, valid explicit choices, sticky audited invalidation/reselection and original-byte preservation. Project views load only the selected vehicle’s context and refresh it with vehicle history. Use the approved absolute disposable configuration and a fresh absolute `DIGINEXT_BILL_CONTEXT_REPORT_DIRECTORY`; run `DIGINEXT_BILL_CONTEXT_PHASE=baseline` then `mutate` without an outer lease. The controller leases each heavy child and requires ordered migrations 1–11. See [Ticket 19 final evidence](docs/implementation/ticket-19-final-evidence.md) for the two qualification epochs, exact scope and platform limits.

## Packaging and release

`npm run build:win` packages the Windows NSIS/portable targets. `npm run build:mac` packages DMG/ZIP targets and requires a macOS host. Output goes to `release/`; the macOS configuration is currently unsigned.

Desktop resources embed only `SUPABASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `DIGINEXT_SERVICE_URL`. Main and renderer use the same selected public build inputs. Production requires an explicit HTTPS service origin. An installed app does not load a neighboring `.env`, database password or service-role key.

`npm run build:linux` creates a native Linux unpacked application. Local automated packaging uses the existing Electron distribution without downloading another platform runtime. Windows NSIS and macOS DMG acceptance require those platforms; Linux unpacked smoke is not installer qualification.

Provision `DATABASE_TYPE`, `POSTGRES_CONNECTION_STRING` with verified TLS/certificate, `SUPABASE_URL`, the public `SUPABASE_AUTH_KEY` (or `VITE_SUPABASE_ANON_KEY`), and `SUPABASE_SERVICE_ROLE_KEY` only in the trusted service process/host secret store. Hosted startup requires `NODE_ENV=production`; development uses its selected file. Deploy and qualify server migrations before distributing the corresponding client. Use a dedicated trusted database role with the required application privileges and RLS authority; never give client roles those privileges. No hosted rollout is performed by these commands.

Migration 6 applies RLS, restrictive client-denial policies and explicit client privilege revocation only to application tables/sequences in the active schema. Existing policy grants do not authorize direct clients. Future tables require their own explicit protection. The disposable test schema is outside the inspected Data API exposure (`public, graphql_public`), and its private photos bucket has no client policies. This is not an audit or change of production exposure. See [Ticket 09 evidence](docs/implementation/ticket-09-evidence.md).

Checks: `test:public-config`, `test:public-access`, `test:desktop:public` and `test:mutation:public`. Live/native commands require the approved explicit test config; Linux native commands use isolated Xvfb. The mutation parent leases each child, so never wrap it in an outer `flock`.

## Workflow

Work on a `feat/<milestone-name>` branch from `master`. Keep each milestone buildable, run the relevant checks, and merge or push only when requested. The [approved cleanup record](docs/cleanup-proposal.md) lists the retired files and retained copies.
