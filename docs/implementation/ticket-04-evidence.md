# Ticket 04 implementation evidence

Branch: `feat/ticket-04-trusted-dashboard`. Baseline: `33ac5fff44751ff179e2d78539bba01157baaf79`. Checked service checkpoint tree: `fa83e2340eda8a339bbff8fc75982e66bb940baf`, implementation `cb6810ec177e4b618d6960cff12f552a775bbfbe`. Checked message-cleanup tree: `8ed652ba5e56f3e02367071c0add5b9b8096ffe8`, follow-up `c16af3a53bbe9630c97b7eb8d5479bb473dd47b3`. Integrated locally into `feat/new-requirements` with a checked merge. Ticket 04 is complete locally.

## Behaviour and approach

The [recorded service architecture](../architecture/trusted-inventory-service.md) selects a Node HTTP service with Render Node Web Service as the intended hosting target, existing Supabase staff identity, and the existing PostgreSQL operations/ledger. Nothing is deployed or purchased. The built executable has development, explicitly guarded disposable, and environment-only hosted startup modes.

Desktop main still authorizes the actual trusted app window, then forwards its verified access token for `GET /v1/dashboard`. The same shared rollup reaches the renderer through the existing preload API. No new IPC channel or renderer Node/HTTP path is introduced. Independent service verification rejects absent/invalid identities without inventory; main sends no database or privileged API credential. Only the rollup moves; unmigrated operations and private runtime configuration remain until tickets 05–09 complete.

Service/database failures return static unsuccessful HTTP responses. Main rejects unavailable, identity-rejected and malformed responses; it never falls back to direct database reads or invents empty success. Initial failures display an alert with Retry, and a successful retry clears the error. Development defaults to its local service origin, selected environments cannot inherit an unrelated origin, and disposable Electron requests must stay on loopback.

## Red and green observations

- Direct anonymous HTTP initially returned a real PostgreSQL-backed 200 response. The service's independent staff verification changed that same request to 401 without inventory.
- The native desktop initially loaded real inventory with no service requests. Moving the existing main handler to the authenticated client made the HTTP-observed journey pass with the expected two-unit/project/available counts.
- A real owned-schema query failure produced a main-process error but left the initial dashboard at “Loading…”. The error/Retry view made the same native case pass; restoring the owned column and clicking Retry loads the actual item and removes the alert.
- Additional checks passed for a stopped listener with still-working unmigrated actions, independent service identity rejection, a real malformed legacy column type rejected at the client boundary, and an unsafe test origin rejected before sending a staff token. The unsafe-origin observer blocks only unexpected transport to a reserved `.invalid` target; real Auth requests and application actions remain unchanged.

## Validation and mutation scope

Use the [guarded disposable setup](disposable-testing.md):

```bash
DIGINEXT_TEST_CONFIG=.env.test.local npm run test:service
DIGINEXT_TEST_CONFIG=.env.test.local xvfb-run -a npm run test:desktop:service
DIGINEXT_TEST_CONFIG=.env.test.local xvfb-run -a npm run test:mutation:service
```

The checked checkpoint passed six native journeys and four direct HTTP/executable cases. They observe real UI/IPC/HTTP and disposable PostgreSQL/Auth, including a built service started on its caller-created schema and clean shutdown of only that process. Startup rejection probes prevent any network attempt with missing/unsafe test settings and synthetic inherited credentials. The service mutation baseline ran these ten cases plus all nine environment checks, nineteen passing cases in total.

The targeted runner killed all twelve service-authentication, HTTP/database failure status, client false-success, response validation, error/retry, test-target and environment-routing regressions. There were zero survivors, timeouts, invalid, uncovered or equivalent outcomes. It requires each intended behavioural failure and classifies infrastructure errors/timeouts separately. The authorization suite also passed its twelve native cases and killed all twelve existing targeted mutants after the main-context/configuration changes, with zero other outcomes. Both reports' 127 input hashes match the checkpoint tree. Generated reports remain uncommitted; these are hand-seeded scopes, not whole-app scores.

The full checkpoint shipping run passed type checking, desktop and service builds, parser (13), sample (2), environment routing (9), environment mutations (7 killed), disposable guards (10), inventory flows (73), import guards (21), surfaces (15), users (15), upgrades (4), fixture recovery (1), connection reuse (1), native inventory (1), native upgrade/restart (1), and native serial/transfer search (6), in addition to the authorization/service suites above. No fixture manifests remained. Unchanged earlier mutation scopes retain their own recorded evidence.

The message-cleanup shipping run constrained code changes to the dashboard message helper and its native assertion. It passed type checking, both builds, parser/sample/environment/guard checks, all nineteen service baseline cases and all twelve service mutants again, with zero other mutation outcomes. Its 127 input hashes match the message-cleanup tree; only the dashboard source/test differ from the checkpoint map. Authorization mutation evidence continues to identify `cb6810e`, whose authority/configuration code is unchanged by this follow-up. No fixture manifests remained after the follow-up run.

## Review

Standards reviewed `33ac5fff → fa83e2340eda8a339bbff8fc75982e66bb940baf` and found no documented-standard breaches. It noted a nonblocking duplication in the three mutation runners' workspace manifests. Their required build inputs are explicitly present in this slice; shared scaffolding can be consolidated with the next service migration, rather than expanding this operation's scope.

Spec independently reviewed the same fixed diff and found no product mismatch, omitted implementation or scope creep. It correctly left the ticket incomplete until final tests, mutations and shipping checks are recorded.

Parent review also found an unnecessary Electron method prefix in the new alert. A native assertion reproduced it; the small renderer message correction made that case pass, including the checked full service suite above. This follows the reviewed service checkpoint as a separate checked change. Parent inspection confirms only the message formatting and native assertion changed; no new service authority or result semantics are introduced.

## Limits

Both staged shipping runs passed. No hosted run, production migration/access audit, installer credential removal, phone/browser/camera qualification or reminder delivery is claimed. Build output targets Node 24; local checks use Node `26.7.0`. Installer private settings and live grants/RLS remain release work for Ticket 09. The six decision tickets are unchanged.
