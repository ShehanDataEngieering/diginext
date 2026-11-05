# Ticket 05 implementation evidence

Branch: `feat/ticket-05-inventory-service`. Baseline: `ea6fb9de8eef96dc6e8e33d9113a4d91761aaf1a`. Reviewed implementation tree: `76be24d2e7e495bc72503dbb69cc9b72ac3dc620`. Broad validation tree: `30883e5fc4846174e49dd7cc4586064a6182523e`. Corrected mutation-runner tree: `6e88ea647a6e6d940c6727e5ed25f2608e2cf0a6`. Implementation: `9f5fc7925f393e14f602c2b44614cc696cd4c85a`. Validation is complete locally; integration uses a checked merge into `feat/new-requirements`.

## Behaviour

Existing preload methods now send catalogue, unit, project, batch-movement and transfer-history operations through the independently authenticated trusted service. JSON parsing is bounded and performs no persistence; execution follows remote staff verification. Existing repositories preserve null-serial manual units, retirement, assignment/status changes, stock counts and transactional movement history. Saved DTOs pass validation in main. No migrated action falls back to desktop database operations.

Public preload signatures remain compatible. Unit update/delete computes removed managed photo references in the same transaction as the saved change; existing main-process cleanup remains until Ticket 06. Photo, workbook, handover and account application operations otherwise stay in their separate migration tickets. Historical Project Stay changes remain Ticket 12 and do not answer Ticket 11.

Staff can recover from duplicate catalogue/project/serial saves in the same open form. Errors appear in that form without Electron method prefixes; rejected saves produce no success toast. Selected development/disposable startup now overrides an inherited unrelated hosted Auth key with the selected project's public key.

## Red and green observations

- Native catalogue/project/unit/history journeys initially performed the existing desktop actions with no corresponding HTTP requests. Each service migration made its same authenticated-request and public saved-state checks pass.
- Duplicate catalogue and project writes initially produced generic service errors hidden behind their sheets. Conflict mapping and in-form alerts made rejection/retry journeys pass; a duplicate unit test similarly moved to the public serial-conflict message.
- The assignment journey reproduced a real rejected batch and an HTTP headers-already-sent error caused by sending success headers before awaiting persistence. Awaiting and serializing the operation before sending success fixed the same journey. Its rejected batch retains the original assignment/history.
- A built disposable service inheriting a synthetic unrelated public Auth key rejected a valid owned staff token (401). Using the explicitly selected project key made the same request return the real saved inventory (200).
- The extended real photo/workbook compatibility check found that cleanup repeated an already-completed delete. Test cleanup now uses the [documented Storage remove operation](https://supabase.com/docs/reference/javascript/storage-from-remove) for one manifest-owned key, and recovery remains explicit and bounded. Successful repeat cleanup was verified against that owned fixture. The extended native photo/workbook check passed in both staged baselines, with no remaining owned fixtures after the first run.

## Validation and mutation scope

The initial combined native suite passed seven inventory service journeys plus one direct HTTP authorization matrix. The matrix sends fifteen catalogue/project/unit/movement/history actions with both absent and invalid identities, then reads the unchanged inventory through authenticated HTTP. These preliminary checks do not replace the final immutable staged run.

The broad staged run passed type checking, desktop/service builds, parser (13), sample (2), environment routing (9), environment mutations (7 killed), disposable guards (10), inventory flows (73), import guards (21), surfaces (15), users (15), upgrades (4), fixture recovery (1), connection reuse (1), native inventory (1), native upgrade/restart (1), and six native search cases with twelve killed search mutations. Its first inventory-service mutation run passed ten baseline cases plus the separate real photo/workbook compatibility case, then reported fifteen kills and one invalid wrong-unit variant. No survivors, timeouts, uncovered or equivalent outcomes were reported; no fixture manifests remained.

The wrong-unit variant unnecessarily cleared the serial, causing an earlier unlabelled UI assertion to fail. The corrected runner changes only its mutated target ID, retains the edited serial, and still requires the intended selected-physical-unit assertion. The invalid attempt is preserved separately and is not counted as a kill. Production source and behavioural tests are identical between the broad and corrected trees. The corrected staged run passed all ten inventory/HTTP/startup baseline cases and the separate real photo/workbook compatibility case. It killed all sixteen inventory-service mutants, with zero survivors, timeouts, invalid, uncovered or equivalent outcomes. Its 140 input hashes match the corrected staged tree. The existing authorization suite also passed all twelve native cases and killed all twelve mutants. The dashboard service suite passed nineteen baseline cases and killed all twelve mutants. Both had zero other outcomes. All three corrected reports share the 140-input digest `ec6d754702445c290c90d3632268993fa32e55af1eb919eef220d3c8cd13e0d0`, which matches the corrected staged source. The search report identifies the broad tree and differs from the corrected map only in the inventory mutation runner; its application source, tests and twelve search variants are unchanged. No fixture manifests remained after the final run. Reports remain generated local artifacts, with the invalid first attempt preserved separately.

The affected rerun repeated type checking, both builds, parser/sample/environment/disposable guards, the ten-case inventory baseline plus real photo/workbook case, all sixteen inventory mutants, and the authorization/dashboard scopes above. Existing core integration, restart and search evidence is tied to the broad tree; only the separately rerun inventory mutant changed afterward. Shipping preflight passed for the corrected run.

Use the [guarded disposable setup](disposable-testing.md) and a native display or isolated X server:

```bash
DIGINEXT_TEST_CONFIG=.env.test.local npm run test:service:inventory
DIGINEXT_TEST_CONFIG=.env.test.local xvfb-run -a npm run test:desktop:inventory-service
DIGINEXT_TEST_CONFIG=.env.test.local xvfb-run -a npm run test:mutation:inventory-service
```

These are hand-seeded critical-rule scopes, not a whole-app mutation score.

## Review

Standards reviewed the fixed baseline against `76be24d`: one documented public-test-boundary breach and one possible duplicated outcome-classification heuristic. The stopped-service test now verifies the absence of a fallback write through a restarted real service's authenticated catalogue read; private SQL is no longer its outcome assertion. The four affected mutation runners share one classifier, retaining separate timeout/infrastructure outcomes and an intended-assertion requirement. Parent review checked both small corrections. Mutation workspace creation also shares one immutable input manifest and refuses source changes during a run, resolving Ticket 04's nonblocking workspace duplication.

Spec independently reviewed the same fixed diff and found no missing/partial implementation, incorrect introduced behaviour or scope creep. It correctly kept completion evidence pending. The parent-run checks above supply the completion evidence; no reviewer test run or service operation is implied. Standards findings are resolved, and Spec has zero implementation findings.

## Limits

This migration does not remove packaged privileged settings, audit production grants/RLS, deploy hosting, implement immutable handover snapshots or qualify phones/scanners/reminders. The installer credential release blocker remains Ticket 09. Targeted mutation counts are not a whole-application score. The six decision tickets remain open.
