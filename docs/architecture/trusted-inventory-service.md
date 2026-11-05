# Trusted inventory service

Ticket 04 selects a Node HTTP service, reusing the existing PostgreSQL application operations, with Render's Node Web Service as the intended hosting target. This is a local implementation decision, not a deployment or purchase. The hosting recipe will pin Node 24 through Render's service environment and keep database/privileged credentials in server environment settings or secret files. Desktop development keeps its current Node tooling.

## First operation and identity

`GET /v1/dashboard` returns the shared `DashboardRollup`. The desktop renderer still calls `window.api.dashboard.rollup()` through preload. Main requires the trusted window's verified session, forwards that staff access token as `Authorization: Bearer …`, and validates the HTTP result. It sends no database URL, password or service-role key. There is no direct-database fallback for a failed dashboard request.

The service independently verifies each token with the existing Supabase Auth user endpoint, including rejection of expiry before/after verification. Decoded claims can reject a token but cannot authorize one. A public project API key suffices for that verification; privileged Auth/Storage keys remain server-only for the later operations that need them. The existing policy remains: a verified staff session can access shared inventory. User-editable metadata and caller-supplied email/role headers do not grant authority. Later designated-reviewer permissions belong to their own tickets.

Absent, malformed and provider-rejected identities receive HTTP 401 without inventory. Database failures receive a static HTTP 503 message without database diagnostics. Main reports authentication, configuration and availability failures as errors. Responses use `Cache-Control: no-store`. Main uses a bounded HTTP request and rejects redirects, invalid service origins and HTTP outside local development/test. Disposable Electron runs can only address a loopback service.

## Persistence and expansion

The service invokes the real `getDashboardRollup` repository over `PostgresAdapter`, preserving the existing result and versioned migration ledger. It does not create a second model or use the public Data API for privileged inventory access. Hosted database connections use the configured verified PostgreSQL TLS connection. Disposable tests use the approved development project and a uniquely owned schema; schema selection stays transaction-local so it does not multiply Supavisor startup pools.

Ticket 05 adds catalogue CRUD, project creation/edit/status, unit list/create/edit/delete, batch assignments/returns and transfer history. Main's existing preload contracts now forward those operations to `/v1/items`, `/v1/projects`, `/v1/item-units` and `/v1/transfers`. The service parses bounded JSON, verifies the staff session before execution, and runs the existing transactional repositories. It computes gallery-removal references with the unit update/delete transaction so the still-local managed-photo cleanup remains compatible. User-correctable conflicts receive bounded public errors; unexpected provider/database details stay behind a static 503 response. A rejected operation cannot send success headers.

Ticket 06 adds authenticated original-byte upload/read/delete and photo-log list/create/project-tag/delete operations. The main file input uses preload path extraction and reads local bytes; no filesystem path or privileged Storage credential crosses the photo HTTP interface. Private object I/O is separate from image policy, with current-reference protection before physical cleanup. Ticket 07 moves workbook building into that same authenticated service and supplies its authorized private photo reader internally.

Ticket 14 adds `GET /v1/vehicles`, `POST /v1/vehicles` and `GET /v1/vehicles/:id` through the same independently authenticated service and protected desktop IPC. A separate private table stores required free-text registration number, vehicle type and owner; migration 4 enables RLS and revokes public/client table and identity-sequence grants. Main validates saved vehicle DTOs and rejects a detail response for a different ID. List/detail errors remain visible and retryable; a rejected save retains the form. Vehicle project stays, mileage, maintenance and deadlines are later slices.

Ticket 07 adds workbook imports, project exports and handover list/create/report operations over the existing parser, transactional reconciler, closeout repository and ExcelJS builders. Main reads selected workbook bytes and writes validated results to the fixed Documents folder; paths never enter the HTTP contract. Account actions (08) now use the same service; database startup configuration still retains main-process access until Ticket 09. The phone website and reminder worker can use the same service without Electron imports. The service factory itself imports no Electron code.

Ticket 09 will remove private desktop runtime/package settings only after those migrations and access-boundary checks pass. The current installer credential exposure remains a release blocker; this first service read does not make existing installers public-only or verify live production grants/RLS.

## Hosting and validation boundaries

Render's native Node runtime accepts custom build/start commands and an explicit `NODE_VERSION`. Use server-held environment settings and a secret-file path for the PostgreSQL CA. Serve the eventual phone website over HTTPS; phone UI/camera delivery, CORS/origin policy for its actual deployment, hosted reminders and production rollout are later work. No Render resource or automatic deployment is created here.

The local commands are `npm run service:dev` (loads only `.env.development.local`, binds `127.0.0.1:3210`) and `npm run dev` in a second terminal. Desktop development defaults to that service origin. An explicit `DIGINEXT_SERVICE_URL` in the selected desktop environment overrides it; production has no local/default service origin and requires an HTTPS origin. Renderer configuration still contains only its two existing public Auth settings.

The eventual Render build command is `npm ci && npm run service:build`; start with `npm run service:start`, `NODE_ENV=production`, `NODE_VERSION=24.22.1` (the documented current Node 24 runtime, recheck at rollout), and Render's `PORT`. Configure `DATABASE_TYPE=postgres`, `POSTGRES_CONNECTION_STRING` with `sslmode=verify-full` and an existing absolute `sslrootcert` path, `SUPABASE_URL`, and `SUPABASE_AUTH_KEY` containing the public project key. Ticket 06 also requires a server-held `SUPABASE_SERVICE_ROLE_KEY` for private Storage; it is never a photo client setting. The existing `VITE_SUPABASE_ANON_KEY` name is accepted for development compatibility. Hosted startup reads process settings, not any root `.env`; no actual production settings are supplied or exercised here. The build targets Node 24; local evidence records the runtime actually tested rather than claiming a hosted run.

The built entry point also accepts `--disposable` only with the explicitly selected guarded test configuration and a caller-created `DIGINEXT_TEST_SCHEMA`. It validates the approved target before opening a connection, verifies the active schema, and uses the same versioned upgrades before listening. The test harness owns that schema and its cleanup. This is the mode used for executable startup tests, never production mode. Service output reports its listening address or a static startup error, without printing configuration or raw provider/database errors.

Development and disposable startup use the selected file's `VITE_SUPABASE_ANON_KEY` for service verification, overriding an unrelated inherited `SUPABASE_AUTH_KEY`. That explicit hosted override is reserved for environment-only production startup.

Tests observe the native desktop UI/IPC and direct HTTP operations against real disposable PostgreSQL/Auth. A listener bound to an ephemeral loopback port runs the same application server used by the service entry point. Fixtures belong only to the current run. Native failure tests break an owned database query and restore it; they do not stub the dashboard action.

References checked 5 November 2026: [Render Node services](https://render.com/docs/deploy-node-express-app), [Node version selection](https://render.com/docs/node-version), [server environment/secret files](https://render.com/docs/configure-environment-variables), [Supabase authentic user verification](https://supabase.com/docs/reference/javascript/auth-getuser).

## Workbook and handover contracts

| Operation | Request | Successful result |
| --- | --- | --- |
| `POST /v1/workbooks/import` | `{fileName,dataBase64,expectedProjectId?,reconcileOnly?}` | `200`, existing `ImportSummary` or `null` for a readable workbook without a recognized inventory layout |
| `POST /v1/workbooks/projects/:id` | `{blank?,existingDataBase64?}` | `200`, `{fileName,dataBase64}` |
| `GET /v1/handovers` | Optional positive-safe-integer `projectId` query | `200`, existing `Handover[]` |
| `POST /v1/handovers` | Existing shared `HandoverInput`, preserving nullable and optional fields | `201`, saved `Handover` |
| `POST /v1/workbooks/handovers/:id` | `{}` | `200`, fresh `{fileName,dataBase64}` |

Import/project JSON envelopes are limited to 96 MiB; original workbook bytes and generated workbook output are limited to 64 MiB. Handover create/export JSON is limited to 1 MiB. These are separate byte limits. Authentication precedes body buffering and execution. Requests carry basenames and canonical base64, never desktop filesystem paths or privileged credentials.

Malformed input receives 400, unsupported content type 415, unverified identity 401, missing saved project/handover 404 and exceeded bounds 413. A genuine workbook decoder exception maps to the scoped safe 400 error. The existing selected-project mismatch guard remains inside the reconciliation transaction and maps to a static 409; its resolver-created project rolls back. Unexpected database/photo-provider errors remain static 503 failures. These classifications do not swallow reconciliation errors or reinterpret readable no-layout workbooks as corrupt input.

Main validates successful workbook filenames, canonical nonempty bounded bytes and the ZIP signature before local writes. Existing filled project bytes are read from the fixed Documents output for dated append; blank templates omit existing history. Busy-file fallback and ordinary filesystem failures remain main-process responsibilities. Handover exports build fresh workbooks. The renderer still uses the existing protected preload methods, including all six workbook/handover session checks, and has no database, Storage or filesystem fallback.

Closeout retains the existing atomic header/items/actions/transfer/project-completion transaction and current metadata/stock rules. Workbook building uses the real private photo store after service authentication. Current project media and current toolbox media are qualified; moved-away unit snapshots, historical metadata correctness and signature-image rendering are not acceptance claims for this migration. See [Ticket 07 evidence](../implementation/ticket-07-evidence.md).

## Photo contract and lifecycle

`POST /v1/photos` accepts supported image extension plus canonical base64 content, bounded to 8 MiB of original bytes (12 MiB JSON envelope). The service checks image signatures before upload and requires explicitly private bucket metadata. `GET /v1/photos/:reference` returns original-byte image data or a genuine missing-object result. Provider failures remain unsuccessful HTTP responses; a 5xx message saying “not found” is still an outage. Main and the shared renderer photo reader preserve this distinction and present visible retry errors.

`DELETE /v1/photos/:reference` refuses objects still referenced by a current unit gallery/cover, photo log or handover signature. Unit edit/delete keeps its saved-state contract and requests best-effort cleanup after metadata commits. Photo-log deletion also commits the logical deletion before best-effort cleanup. This retains existing metadata success semantics; unavailable cleanup can retain a private orphan. No background garbage collector or immutable snapshot completion is claimed.

Migration 3 adds a private deletion-intent table. Cleanup and every reference writer share transaction-scoped PostgreSQL advisory locks, including handover signatures. A save that commits first protects its object; cleanup that reserves first commits deletion intent before contacting Storage, so concurrent or stale saves receive a conflict instead of relinking possibly deleted bytes. An ambiguous Storage failure keeps that intent and permits idempotent removal retries; the user must upload again to create a new reference. The marker records intent, not proof that bytes were removed. No database transaction is held during provider I/O. RLS and revoked public/client grants protect this new server-owned table; this is not an audit of existing production tables.

This uses [transaction-level advisory locks](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS), which release at transaction end and work with transaction pooling. The schema-scoped namespace isolates disposable databases. Reference locks are acquired in a consistent order when saving a gallery.

Handover completion first locks its affected unit rows in ID order, then protects its signature reference. Unit saves also acquire the row before photo locks. This avoids a unit-save/handover lock cycle when a signature is shared with a gallery image.

A server-only original-byte object store separates bucket/privacy/upload/read/remove I/O from image policy. Later PDF bills can use a document policy over that boundary. Current image routes do not accept PDFs. Completed-evidence snapshots and their reference protection remain Ticket 13; current galleries are editable. The existing ExcelJS extension mapping is retained during the photo migration, and this slice's workbook media checks qualify PNG rather than claiming new WebP/BMP conversion support.

Photo tests observe real native file input/IPC, authenticated HTTP and disposable PostgreSQL/Auth/private Storage. Provider HTTP controls inject failures or bucket metadata without changing the application actions or actual bucket policy. The guarded harness records each unique intended upload key before sending bytes and cleans only those owned keys; an explicit upload collision is excluded from cleanup. Old photo references and recovery manifests remain compatible.

## Account-management contract

Settings keeps its existing typed preload methods, including their compatible legacy token argument. Protected main handlers ignore that label and forward only the registered window's verified access token. Main verification uses the public Auth key. The service independently verifies identity before reading account request bodies or calling the privileged Auth provider. Any verified staff member can manage accounts; the informational `isAdmin` field confers no permission.

`GET /v1/users` returns `AppUser[]`; `POST /v1/users` accepts `{email,password}` and returns a created `AppUser` (201). `PATCH /v1/users/:uuid/password` accepts `{password}`, and `PATCH /v1/users/:uuid/disabled` accepts a boolean `disabled`; both return the saved public account. `DELETE /v1/users/:uuid` returns `null`. The existing total-account deletion guard rejects removal of the last account (409). Settings retains its existing hidden self-disable/delete controls; there is no new global admin-only policy or active-account-count rule.

Only the service calls Auth admin endpoints using its explicit `accounts` configuration. Provider errors produce static failures; responses never echo passwords, keys, raw configuration or provider bodies. Directory reads paginate. Creates keep `email_confirm: true`, without invitations or confirmation mail. Public results contain only `id`, `email`, `createdAt`, `lastSignInAt`, `isAdmin` and `disabled`; main validates and projects those fields again. This migration does not remove startup database settings or the full packaged environment: Ticket 09 remains the release blocker.

## Public desktop distribution

Ticket 09 separates public desktop configuration from trusted service configuration. Electron startup registers IPC and opens the window without opening a database, applying migrations or seeding. Service startup performs those trusted operations. Packaged main and renderer embed the selected public build values; the builder no longer copies a full environment resource. The selected development file and explicit guarded test controller remain separate from legacy production configuration.

Migration 6 restricts the named application tables in the current schema: RLS, a restrictive deny policy for `anon`/`authenticated`, and revoked PUBLIC/client table and associated sequence privileges. It does not revoke schema-wide tenant grants or change the Data API's exposed schemas. The trusted database connection must have deliberate table privileges and authority to operate behind these policies (the approved disposable controller uses the existing database owner). Future tables and deployment role provisioning require explicit review. Client Storage policies are unnecessary for this service-only access model; keep the photos bucket private and avoid policies granting direct client object access.

Server secrets are provisioned through process configuration/host secret storage, separately from public build inputs; see README. A client archive is public material. Local Linux unpacked-package tests exercise actual native IPC, HTTP, Auth, Storage and disposable persistence; no Windows/macOS installer or hosted deployment is implied. References: [Supabase Data API security](https://supabase.com/docs/guides/api/securing-your-api), [Storage access controls](https://supabase.com/docs/guides/storage/security/access-control).
