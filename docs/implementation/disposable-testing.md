# Disposable inventory verification

Ticket 01 adds a guarded native Electron journey. It does not fix the production IPC authentication or privileged-installer findings; those remain tickets 03–09.

## Provision configuration

Use a separate non-production Supabase project that the team has explicitly approved as disposable. The reviewed project registry is in `src/main/config/disposableEnvironment.ts`; adding a new target requires a reviewed source change. Production and arbitrary project references are refused, even when a test schema name is supplied.

Create a private, git-ignored `.env.test.local`, with mode `0600`. Copy only the development project's database and API settings from `.env.development.local`; never use `.env`, `.env.production.local`, production data, or a production workbook. Set:

| Setting | Requirement |
| --- | --- |
| `DIGINEXT_TEST_PROJECT_REF` | The approved disposable project reference. |
| `DIGINEXT_TEST_DISPOSABLE` | Literal `true`, acknowledging that tests create and remove their owned fixtures. |
| `DATABASE_TYPE` | Literal `postgres`. |
| `POSTGRES_CONNECTION_STRING` | Matching project, `/postgres`, port 5432, password, `sslmode=verify-full`, and a readable `sslrootcert` path. Use the session pooler or direct connection; transaction pooling is unsuitable for the schema search path. Other URL query overrides are refused. |
| `SUPABASE_URL`, `VITE_SUPABASE_URL` | The same approved project's HTTPS API URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | Development secret/service-role key, confined to the test harness and main process. |
| `VITE_SUPABASE_ANON_KEY` | Development publishable/anon key for renderer sign-in. |
| `SEED_XLSX_PATH` | Empty or omitted. External inventory seeding is refused. |

Select the file explicitly for every service-backed command: `DIGINEXT_TEST_CONFIG=/absolute/path/to/.env.test.local`. There is no implicit environment fallback. The renderer build and main-process fixture use that same validated selection. Missing files, incomplete settings, unknown targets, mixed projects, known production targets, unsafe TLS, and external seed paths fail before service operations.

Tests need permission to create a private schema, create confirmed synthetic Auth users, and upload/delete their own Storage objects in the disposable project's private `photos` bucket. Auth fixtures use unique `@example.com` identities and administrative confirmation, without sending invitation/reset mail. Do not configure customer recipients or SMTP as part of this setup.

## Tools and commands

The lockfile pins Playwright 1.64.1. Tests use its Electron support with the installed Electron binary, the actual preload/IPC/repositories and PostgreSQL. No Chromium browser download is needed. The Node test runner reports the journeys; `tsconfig.test.json` includes the test code in type checking.

Offline commands:

```bash
npm run typecheck
npm run test:parse
npm run test:sample
npm run test:env
npm run test:disposable
npm run test:mutation:sample
npm run test:mutation:env
npm run test:mutation:disposable -- --guards-only
```

Guard checks launch real test entry points with synthetic configuration and block outbound network access at the socket/fetch boundary. Unix sockets used by the TypeScript loader remain available. A rejected setup must fail before any external connection; application actions are not stubbed.

Service and native commands, after explicitly selecting the configuration:

```bash
DIGINEXT_TEST_CONFIG=.env.test.local npm run test:integration
DIGINEXT_TEST_CONFIG=.env.test.local npm run test:guards
DIGINEXT_TEST_CONFIG=.env.test.local npm run test:surfaces
DIGINEXT_TEST_CONFIG=.env.test.local npm run test:users
DIGINEXT_TEST_CONFIG=.env.test.local node --import tsx test/integration/fixtureRecovery.ts
DIGINEXT_TEST_CONFIG=.env.test.local npm run test:desktop
DIGINEXT_TEST_CONFIG=.env.test.local npm run test:mutation:disposable
```

The desktop harness builds to a fresh temporary output, so it does not overwrite a running development bundle. It creates separate Electron userData, documents and Auth state. It checks that a real native window is visible, signs in, creates an assigned unit through UI/IPC, reloads persisted inventory and rollup results, and verifies a real duplicate-serial save rejection without false success.

On Linux, supply `DISPLAY`/`XAUTHORITY` for an X server; the harness can obtain the active session's display variables from `systemctl --user show-environment`. A separate Xvfb server is preferable for unattended runs and avoids interacting with the user's desktop. With the distribution's Xvfb and xauth tools installed:

```bash
DIGINEXT_TEST_CONFIG=.env.test.local xvfb-run -a npm run test:desktop
DIGINEXT_TEST_CONFIG=.env.test.local xvfb-run -a npm run test:mutation:disposable
```

This remains native Electron testing, not a renderer-only web preview. No desktop configuration changes are required. This implementation was also exercised with Xvfb extracted into the user's test-tool cache, without installing a system package.

## Ownership and cleanup

Each database run chooses a UUID schema, verifies the session search path before creating it, creates without replacing an existing schema, and drops only the schema it successfully created. Existing repository/import suites use synthetic workbooks. Auth fixtures and Storage references are unique and bounded. Normal `finally` cleanup closes Electron and removes the test profile, schema, accounts and local files. Photo ownership is forgotten only after Storage confirms absence or acknowledges fixture cleanup; an outage cannot be treated as confirmed deletion.

Schema selection is transaction-local, applied before each scoped operation; the connection URL carries no schema startup option. This avoids creating a separate Supavisor backend pool for every short-lived schema and restores session settings at transaction end. Fixture and native test pools permit at most two connections per process. The approved-target/TLS/port guards still run before setup; transaction-mode pooling is not enabled by this change.

`test:connections` exercises four successive empty inventories, writes and reads their distinct items through application operations, then checks only the backend identities captured from its own connections. `test:mutation:connections` reinstates per-schema startup options and must detect the retained backends. Neither command terminates server sessions. Like the other service tests, select `DIGINEXT_TEST_CONFIG` explicitly.

Credential-free manifests under the git-ignored `output/testing/fixtures/` record fixture identity and approved target. They survive ordinary process/host interruption. If cleanup was interrupted, inspect a manifest locally, then pass only the intended owned manifests to recovery:

```bash
DIGINEXT_TEST_CONFIG=.env.test.local node --import tsx test/support/cleanupFixture.ts /absolute/path/to/owned-manifest.json
```

Recovery revalidates the target, refuses unrecognized identifiers, verifies a recorded Auth identity before deleting it, and leaves manifests in place when cleanup fails. It never scans or sweeps service resources. The recovery check proves an explicitly selected schema/account are removed while another owned schema remains usable.

A host restart cannot run a JavaScript `finally` block. A crash between remote creation and local manifest recording can still leave an unrecorded fixture; do not infer ownership from a matching prefix or delete it automatically. Early development runs interrupted before manifests were introduced have no asserted cleanup evidence. Handle any such leftovers only after independently verifying ownership. No production fixture has been provisioned or inspected by this workflow.

## Mutation policy and limits

`test/mutation/disposableEnvironment.ts` seeds explicit regressions into isolated temporary source copies and reruns public guard or real native journeys. It includes missing/incorrect target controls, renderer selection, fabricated success after a failed save and an IPC success response without persistence. Native mutants use the real database failure/success paths.

Reports in `output/testing/` include commands, source SHA-256 identities, selection and outcomes. Killed, survived, timed-out, invalid, uncovered and equivalent outcomes remain separate. A process/test time-budget expiry is a timeout; an assertion observing a missing/wrong result is a behavioural failure. Every non-equivalent in-scope mutant must be killed; a timeout/invalid run must be investigated. The fallback-to-legacy-file candidate is equivalent for target safety because the separate production-file guard also rejects that same `.env` project; both review axes examined this justification.

The guard mutation process budget is 180 seconds after a measured 60-second unmodified guard run exceeded the earlier 45-second wrapper budget on a busy machine. Assertions and no-network requirements are unchanged. Native authorization mutation results additionally require the specific expected behavioural assertion; provider connection exhaustion is an invalid run, never a killed mutant.

Mutation reports identify the complete tested source/test/build input tree separately from contextual Git HEAD, so staged changes remain attributable. These are hand-seeded, scoped mutations, not an automatic whole-app score. Existing six sample mutations and seven environment-routing mutations retain their own scopes. Native camera, mobile/browser, worker/email and future vehicle/condition rules are not covered by Ticket 01. References: [Playwright Electron support](https://playwright.dev/docs/api/class-electron), [Supabase connections and TLS](https://supabase.com/docs/guides/database/connecting-to-postgres), [confirmed Auth fixture creation](https://supabase.com/docs/reference/javascript/auth-admin-createuser).

PostgreSQL upgrade and full-restart checks added by Ticket 02 are described in [its evidence](ticket-02-evidence.md).

Ticket 08 records `auth-intent` manifests before native account creation and promotes a confirmed public result to an ordinary UUID/email `auth` manifest. Explicit-path recovery also accepts an intent for its exact generated email and approved target; this covers a lost create response without any prefix cleanup. The helper lists provider pages to find only that exact recorded identity. It never disables or deletes unrelated staff.
