# Trusted inventory service

Ticket 04 selects a Node HTTP service, reusing the existing PostgreSQL application operations, with Render's Node Web Service as the intended hosting target. This is a local implementation decision, not a deployment or purchase. The hosting recipe will pin Node 24 through Render's service environment and keep database/privileged credentials in server environment settings or secret files. Desktop development keeps its current Node tooling.

## First operation and identity

`GET /v1/dashboard` returns the shared `DashboardRollup`. The desktop renderer still calls `window.api.dashboard.rollup()` through preload. Main requires the trusted window's verified session, forwards that staff access token as `Authorization: Bearer …`, and validates the HTTP result. It sends no database URL, password or service-role key. There is no direct-database fallback for a failed dashboard request.

The service independently verifies each token with the existing Supabase Auth user endpoint, including rejection of expiry before/after verification. Decoded claims can reject a token but cannot authorize one. A public project API key suffices for that verification; privileged Auth/Storage keys remain server-only for the later operations that need them. The existing policy remains: a verified staff session can access shared inventory. User-editable metadata and caller-supplied email/role headers do not grant authority. Later designated-reviewer permissions belong to their own tickets.

Absent, malformed and provider-rejected identities receive HTTP 401 without inventory. Database failures receive a static HTTP 503 message without database diagnostics. Main reports authentication, configuration and availability failures as errors. Responses use `Cache-Control: no-store`. Main uses a bounded HTTP request and rejects redirects, invalid service origins and HTTP outside local development/test. Disposable Electron runs can only address a loopback service.

## Persistence and expansion

The service invokes the real `getDashboardRollup` repository over `PostgresAdapter`, preserving the existing result and versioned migration ledger. It does not create a second model or use the public Data API for privileged inventory access. Hosted database connections use the configured verified PostgreSQL TLS connection. Disposable tests use the approved development project and a uniquely owned schema; schema selection stays transaction-local so it does not multiply Supavisor startup pools.

Ticket 05 adds catalogue CRUD, project creation/edit/status, unit list/create/edit/delete, batch assignments/returns and transfer history. Main's existing preload contracts now forward those operations to `/v1/items`, `/v1/projects`, `/v1/item-units` and `/v1/transfers`. The service parses bounded JSON, verifies the staff session before execution, and runs the existing transactional repositories. It computes gallery-removal references with the unit update/delete transaction so the still-local managed-photo cleanup remains compatible. User-correctable conflicts receive bounded public errors; unexpected provider/database details stay behind a static 503 response. A rejected operation cannot send success headers.

Photos (06), workbook/handover operations (07), and staff management (08) retain their main-process operations and configuration until each moves. The phone website and reminder worker can use the same service without Electron imports. The service factory itself imports no Electron code.

Ticket 09 will remove private desktop runtime/package settings only after those migrations and access-boundary checks pass. The current installer credential exposure remains a release blocker; this first service read does not make existing installers public-only or verify live production grants/RLS.

## Hosting and validation boundaries

Render's native Node runtime accepts custom build/start commands and an explicit `NODE_VERSION`. Use server-held environment settings and a secret-file path for the PostgreSQL CA. Serve the eventual phone website over HTTPS; phone UI/camera delivery, CORS/origin policy for its actual deployment, hosted reminders and production rollout are later work. No Render resource or automatic deployment is created here.

The local commands are `npm run service:dev` (loads only `.env.development.local`, binds `127.0.0.1:3210`) and `npm run dev` in a second terminal. Desktop development defaults to that service origin. An explicit `DIGINEXT_SERVICE_URL` in the selected desktop environment overrides it; production has no local/default service origin and requires an HTTPS origin. Renderer configuration still contains only its two existing public Auth settings.

The eventual Render build command is `npm ci && npm run service:build`; start with `npm run service:start`, `NODE_ENV=production`, `NODE_VERSION=24.22.1` (the documented current Node 24 runtime, recheck at rollout), and Render's `PORT`. Configure `DATABASE_TYPE=postgres`, `POSTGRES_CONNECTION_STRING` with `sslmode=verify-full` and an existing absolute `sslrootcert` path, `SUPABASE_URL`, and `SUPABASE_AUTH_KEY` containing the public project key. The existing `VITE_SUPABASE_ANON_KEY` name is accepted for development compatibility. Hosted startup reads process settings, not any root `.env`; no actual production settings are supplied or exercised here. The build targets Node 24; local evidence records the runtime actually tested rather than claiming a hosted run.

The built entry point also accepts `--disposable` only with the explicitly selected guarded test configuration and a caller-created `DIGINEXT_TEST_SCHEMA`. It validates the approved target before opening a connection, verifies the active schema, and uses the same versioned upgrades before listening. The test harness owns that schema and its cleanup. This is the mode used for executable startup tests, never production mode. Service output reports its listening address or a static startup error, without printing configuration or raw provider/database errors.

Development and disposable startup use the selected file's `VITE_SUPABASE_ANON_KEY` for service verification, overriding an unrelated inherited `SUPABASE_AUTH_KEY`. That explicit hosted override is reserved for environment-only production startup.

Tests observe the native desktop UI/IPC and direct HTTP operations against real disposable PostgreSQL/Auth. A listener bound to an ephemeral loopback port runs the same application server used by the service entry point. Fixtures belong only to the current run. Native failure tests break an owned database query and restore it; they do not stub the dashboard action.

References checked 5 November 2026: [Render Node services](https://render.com/docs/deploy-node-express-app), [Node version selection](https://render.com/docs/node-version), [server environment/secret files](https://render.com/docs/configure-environment-variables), [Supabase authentic user verification](https://supabase.com/docs/reference/javascript/auth-getuser).
