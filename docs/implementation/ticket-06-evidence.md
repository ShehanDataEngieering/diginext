# Ticket 06 implementation evidence

Branch: `feat/ticket-06-photo-service`. Baseline: `03bf54e7be63b3e267fcaeb43b96da9970619414`. The complete checked implementation tree is `ea2d7d5fae234e3e6a990c7edfa1cb11700386f0`; final evidence updates change documentation only. Local implementation and integration hashes are recorded at the integration checkpoint. No push or deployment is included.

Implementation commit: `79f003a59daf67804fc5023fc9766fe9a110c94c`. The checked implementation is integrated into `feat/new-requirements` with a non-fast-forward merge; its merge hash is recorded in the local handoff and Git history. The photo and upgrade reports' complete input maps match this implementation commit.

## Behaviour

Existing photo import/read and photo-log operations now use authenticated HTTP through main/preload. Main extracts the selected file path through the existing preload bridge, reads bounded local image content, and sends extension/base64 rather than a filesystem path. The service independently verifies staff identity, accepts canonical supported image content up to 8 MiB, checks signatures, and uses a server-only private original-byte object store. Current photo APIs do not accept PDFs. New keys use 128-bit random identifiers; legacy references and recovery records remain compatible.

Gallery cover/order, previews, lightboxes and photo-log project tags retain their public contracts. Workbook builders now receive an authenticated photo reader; main's photo module contains no privileged Storage I/O. Workbook/handover application logic and account management remain in their separate migration tickets, and private installer settings remain until Ticket 09.

Current unit gallery/cover, photo-log and handover-signature references protect shared objects. Direct referenced-object deletion returns 409. Migration 3 records deletion intent under transaction-scoped locks shared by reference writers, before any provider removal. Concurrent/stale saves cannot relink a retired reference; a save that commits first protects the object. Unit edits/deletes and photo-log deletion keep existing metadata success semantics with best-effort physical cleanup afterward; a failed cleanup may retain a private orphan plus durable intent. Immutable completed-evidence snapshots are Ticket 13, and no snapshot completion or background garbage collector is claimed.

Shared renderer read handling distinguishes unavailable Storage from a missing object, shows a cleaned-up alert and retries the original reference. Failed uploads add no successful photo. Private provider diagnostics and Electron invocation details stay out of those messages.

## Red and green observations

- Native upload/gallery/view originally worked through direct main Storage calls without photo HTTP requests. Moving image content and reads through the service made the same request-boundary, original-byte and decoded-thumbnail checks pass.
- HTML named as a PNG originally returned an uploaded reference. Service signature validation made that same public IPC call fail with an unsupported-content reason.
- Photo-log CRUD/tagging and unit-gallery cleanup originally performed their existing actions without authenticated service requests. Their same public saved-state and physical cleanup checks passed after migration.
- Deleting a photo-log entry originally erased an image still needed by a unit gallery. Current-reference protection preserved that original image and its decoded thumbnail.
- Blocking only main's direct Storage transport produced an exported workbook containing the logo alone. The authenticated workbook reader restored the actual image in the reopened workbook, with zero direct client Storage attempts.
- Controlled upload/read outages reached actual service Storage operations. Native fields/cards originally omitted accessible error feedback or showed an empty placeholder. Alerts, cleaned-up errors and retry actions made those same journeys pass without inventing successful image state.
- Missing bucket privacy metadata originally allowed an upload. Requiring an explicit private flag rejected that same controlled provider response. The separate public-bucket case also passes without changing the actual bucket's policy.
- An HTTP 503 whose provider message said “Object not found” originally became HTTP 200/null. Status-aware missing-object handling made the same real service request return an unsuccessful availability response.
- Independent review found a second picker-specific read path. Its actual project → toolbox photos → From Photo Log journey originally omitted the outage alert; the shared read/retry state made it recover the original image and save the project tag.
- A controlled provider delete paused after its reference check originally allowed a concurrent photo-log save (201), leaving metadata pointing to removed bytes. Durable deletion intent and shared transaction locks made the same save return 409. The checks also cover new/edited unit references and last-photo-log cleanup. The opposite ordering uses a real PostgreSQL trigger gate: a committing save succeeds and cleanup refuses to erase its original object. Failed cleanup retains the intent and safely retries the same object.
- Standards review found opposing photo/unit lock order between handover completion and a unit save. A native public-operation race using a real PostgreSQL trigger reproduced the resulting failed save. Handovers now acquire their unit rows in ID order before signature protection, and direct unit updates acquire their row before photo locks. The same native regression passed, and reversing the fix was killed by that public-operation assertion.

The Browse journey needed an actual hover to reveal its existing cover control; that was a test interaction correction, not a claimed product fix. It then passed real multi-file selection, changed cover, save/reload and lightbox order using two independently decodable PNGs.

## Validation

The shipping preflight exported the exact staged tree to a temporary directory, checked the root target guard before provider I/O, and passed both type checks and the desktop/service builds. The photo baseline passed fifteen native Electron journeys and nine direct HTTP cases (24 total), plus the selected existing native authorization lifecycle before mutations. The HTTP cases cover both concurrent operation orderings, stale unit/log writers, failed cleanup/retry, seven operations with missing/invalid/forged identities, unchanged saved photo-log state, refusal of a referenced-object delete, unsigned provider probes of an owned private object, content/size rejection, and outage classification.

The same staged preflight also passed parser13, sample CLI2, environment routing9, environment mutants7, disposable guards10, inventory flows73, import guards21, photo/export/auth surfaces15, account checks15, upgrade baseline4 and its six mutants, fixture recovery1, connection isolation1, dashboard/startup HTTP4, inventory HTTP1, native inventory1, native upgrade/restart1, native search6, native dashboard6, native inventory-service7 and native authorization12. These remain their named scopes, not a whole-application coverage percentage. The legacy upgrade fixture seeds its released format directly; current flow fixtures run current upgrades.

All twenty-nine photo mutants were killed by their intended behavioural assertions: 0 survived, 0 timed out, 0 invalid, 0 uncovered and 0 equivalent exclusions. They target service and desktop authorization, write-before-rejection, image signatures/size, public/unknown bucket metadata, false upload/read success, shared-reference cleanup, concurrent reference writers/deletion intent/locks, handover/unit lock order, unit edit/delete cleanup, saved project tags, workbook media, retry/error visibility and credential headers. The report records 153 tested input files with SHA-256 `8c85d1d12479d89abbf28608fdb06e3ed8e51c66bbb913c5716a2a3eaaf217e5`; every recorded file hash matched the staged tree. Local Node was 26.7.0; the hosted Node 24 target is not claimed as exercised. Generated reports remain ignored local artifacts. No whole-application mutation score is claimed.

Use the [guarded disposable setup](disposable-testing.md), with a native display or isolated X server:

```bash
DIGINEXT_TEST_CONFIG=.env.test.local npm run test:service:photos
DIGINEXT_TEST_CONFIG=.env.test.local xvfb-run -a npm run test:desktop:photos
DIGINEXT_TEST_CONFIG=.env.test.local xvfb-run -a npm run test:mutation:photos
```

The harness observes real provider upload requests and records only this run's unique intended keys before sending content. Cleanup/recovery uses explicit owned records; a known upload collision is excluded. Provider HTTP controls alter failures or reported metadata while real application operations, persistence and normal provider traffic stay active. Generated reports remain local artifacts.

## Review

Parent review consolidated photo read/retry handling, separated request parsing from operations, and separated image policy from private byte I/O. The first independent review of tree `1c4e4c20d140a5da6c0bbb12aa109458fa6d813e` found two possible duplication smells on Standards and the unhandled picker plus cleanup race on Spec. Both material findings received public-operation regressions and fixes; the validator and fixture duplication were consolidated. Review of tree `7aebc00cb8f4eaedf8aa8b2418ab78dd77a7b86e` found the lock-order conflict on Standards; Spec had no material defect. The stale README mutation count was corrected.

### Standards

Fresh read-only review of final implementation tree `ea2d7d5fae234e3e6a990c7edfa1cb11700386f0`: no documented-standard violations or material heuristic smells. Unit rows precede photo locks consistently in the corrected unit-save/handover paths.

### Spec

Fresh independent read-only review of the same tree: no material missing implementation, scope creep or incorrect behaviour found. The reviewer correctly required the then-pending acceptance evidence before completion; the staged runs and mutations above subsequently passed. Neither reviewer ran tests or claimed production validation.

The first shipping preflight stopped because the legacy photo/export script's safe generic error omitted the disposable-guard marker during missing-config refusal. The script still refused before network I/O. Its diagnostic now identifies a guard rejection without printing configuration; all ten guard checks passed again. No failing preflight was bypassed.

An additional requested visible smoke run on the active Linux desktop passed real item/project forms, unit assignment, Browse upload/view, search and reload with no uncaught renderer errors. Its isolated demo remains separate from the staged suite and keeps its own schema/account/photo manifests until its window closes. The initial smoke runner was corrected to dismiss project creation's automatic assignment panel with its actual Skip button. The screenshot/report are local artifacts, and no extra product fix or test-suite completion is inferred from that runner correction.

## Limits

No production grant/RLS audit, hosted rollout, public-only installer, phone/browser/camera/scanner qualification, immutable handover snapshot or email delivery is claimed. Private provider probes cover only owned test objects in the approved development project. The existing ExcelJS extension mapping is retained; this slice qualifies PNG workbook media and does not claim new WebP/BMP conversion. The six decision tickets remain open.
