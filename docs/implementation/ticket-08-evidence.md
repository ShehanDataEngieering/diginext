# Ticket 08 — Account management behind the service

Implemented and checked locally on `feat/ticket-08-user-management-service`, based on checked Ticket 07 integration `6c9e80741fb7d04a1bdabc7096fcc8d5cf9d5850`. Final acceptance is 15/15, scoped critical mutations are 20/20 intended kills, and both independent source review axes have no remaining material findings. Typecheck, desktop/service builds and shipping preflight passed. This is not an integration or Ticket 09 completion claim.

## Behaviour and scope

Settings list/create/password/disable/re-enable/delete actions now cross protected main IPC and independently authenticated HTTP. The compatible caller token argument does not establish authority. Main verification uses the public Auth key, and only the service holds the account-operation provider credentials. The deleted legacy main module has no desktop call-path replacement that contacts Auth admin directly.

Any verified staff member retains management access. `isAdmin` remains informational. The existing total-account deletion guard remains; this work does not invent an active-account count or global administrator policy. Settings keeps its existing hidden self-disable/delete buttons. New users remain administratively confirmed, without invitations or customer email.

Account request bodies are read after service authentication. The service projects public account fields, validates provider timestamps and returns static unexpected failures. Main validates/project results again. Settings retains masked create/reset inputs after failure and offers directory retry rather than displaying an empty-success result. No schema migration is introduced.

Startup database/private settings and full-environment packaging still belong to Ticket 09. This branch does not claim a public-only distributed client, a production grant audit, hosted deployment or production changes.

## Vertical evidence

All commands select the approved absolute `DIGINEXT_TEST_CONFIG` and an owned `output/testing/ticket08` fixture directory. Heavy/live children acquire the shared `live-heavy.lock` before setup and hold it through cleanup. Native tests use real Electron/Xvfb with isolated bundles/profiles/Documents.

- First tracer: the actual native Settings lifecycle and real Auth saved outcomes passed, then the final `account GET must cross the independently authenticated service` assertion failed. The same tracer passed after the vertical migration. The first attempted GREEN timed out when the User disabled toast covered Enable; normal Close toast actions resolved that actionability issue. No timeout is counted as product RED or mutation kill.
- Directory failure tracer failed before accessible error/retry UI existed, then passed with the real provider restored.
- Native boundary tracer confirmed unbound/forged/expired/disabled/signed-out denials but failed because main used the privileged Auth key. It passed after public-key selection.
- Provider failure tracer proved retained masked create input but failed on exposed IPC method text. It passed after using the shared public error formatter; reset failure retained the old credential and the same form retried successfully.
- Direct HTTP malformed-provider tracer failed with HTTP 200 for an object-valued timestamp, then passed with static HTTP 503 after strict projection validation.

Artifacts are ignored under `output/testing/ticket08/`: `first-red.log`, `first-green.log` (actionability timeout), `first-green-retry.log`, `directory-red.log`, `directory-green.log`, `public-key-red.log`, `public-key-green.log`, `retained-red.log`, `retained-http-green.log` (four passing cases plus the next malformed DTO RED), and `malformed-green.log`. Intermediate checks identify their selections; they are not the consolidated final baseline.

Auth tests create only exact owned synthetic identities, record intent before creation, and clean only their exact emails/IDs. Last-account and paginated-directory policy use a narrowly controlled external provider HTTP seam, with real application operations and independently verified real staff sessions. They never arrange a single-account tenant by changing unrelated staff. Native lifecycle/password smoke uses the real provider. No screenshots or raw credential bodies are committed.

## Final validation

The first frozen 26-case baseline passed 25 cases, including all 13 Ticket 07 workbook cases, executable startup and existing expiry/sign-out cases. The native lifecycle stopped on an actionability timeout while closing shifted toast locators. A later 15-case affected baseline passed 14 cases, including duplicate conflict and both explicit manifest recovery paths; lifecycle stopped when an expiring toast detached. These are preserved in `mutations/baseline.log` and `mutations-final/baseline.log`; neither run began mutations or supplies a kill count.

The lifecycle harness now dismisses each specifically named success toast immediately after its outcome. Ordinary Close toast UI is used, with original timeouts and assertions preserved. The focused native lifecycle rerun passed, followed by the final consolidated **15/15** baseline in `mutations-acceptance/baseline.log` (123.3 seconds). This final selection includes five native account cases, six direct HTTP account/recovery cases, two executable service startup cases and the existing expiry-during-verification and Settings sign-out cases.

Frozen source/test/build input digest: `e7d5d58461131b2dce3fdae3a7438f51c0f7d7853dab8e01048e43f55161f09d` (`input-map-acceptance.json`). Reviewed implementation/staged tree: `6edb934cc8411cc25bf67e83556e76485ebe580b`. Subsequent closeout prose does not change those tested implementation bytes. Local runtime: Node 26.7.0; no hosted Node 24 run is claimed.

The **20/20** scoped mutants were killed by their intended selected assertions. There were **zero** survivors, timeouts, invalid runs, uncovered cases or equivalent exclusions. The report is `mutations-acceptance/report.json`, with exact before/after file hashes, selected test names, failure criteria and per-mutant logs. Scope: all five main account guards, caller-token substitution, privileged verification key, independent service identity, expiry, last-account deletion, pagination, provider failure status, DTO/private-field filtering, timestamp validation, password minimum, directory retry and retained create/reset passwords. This is not a whole-application score.

`preflight-full.log` records the explicit SAFE SHIP_CHECK: exact staged source map and completed mutation results, `npm run typecheck`, `npm run build -- --mode test --outDir output/testing/ticket08/preflight-build`, `npm run service:build`, parser **13/13**, sample **2/2**, and environment selection **9/9**, followed by `PREFLIGHT OK`. Heavy commands each acquire the shared lease. The selected private configuration scan also passed without printing values. Final documentation changes reuse these identical tested input bytes, with another staged secret/branch/integrity preflight before the local commit.

Commands: `npm run test:service:users`, `xvfb-run -a npm run test:desktop:users`, and `xvfb-run -a npm run test:mutation:users`, after explicitly selecting the approved test config. The mutation parent locks every selected child; do not add an outer lock. The immutable acceptance run used `output/testing/ticket08/acceptance-freeze`, with its report written to the original worktree's `mutations-acceptance` directory. No private config was copied into that source snapshot.

All owned fixture directories were checked for retained manifests at closeout. Earlier failed baseline artifacts remain separate and are not silently reclassified as successful tests or mutation kills.

## Standards

Fresh inherited-provider native Matt Standards review found two material fixture issues: unsupported pending-create manifests, and intent allocation outside protected cleanup. Both were fixed. Its concluding read-only review of frozen tree `6edb934cc8411cc25bf67e83556e76485ebe580b` against the supplied base reported zero remaining material findings. No reviewer tests/builds/live operations were run.

## Spec

Fresh inherited-provider native Matt Spec review identified safe duplicate-provider wire-format handling and the same identity recovery gap. The service now recognizes both `error_code` and string `code`; creation intents support explicit recovery and confirmed ID promotion. Its concluding read-only review of the same frozen tree reported zero remaining material findings. No reviewer tests/builds/live operations were run.

## Integration touchpoints

Shared surfaces are `src/main/ipc/dataHandlers.ts`, `src/service/server.ts`, `src/service/index.ts`, `src/main/auth/verifySession.ts`, `package.json`, and test Auth/service/desktop support. Ticket 15's account lookup must keep the service-backed `listUsers(accessToken)` import/call. Preserve both lanes' routes, handlers and scripts during checked integration. Ticket 15 owns migration 5; Ticket 08 has none. No root integration, branch switch, push, PR or worktree removal is performed here.
