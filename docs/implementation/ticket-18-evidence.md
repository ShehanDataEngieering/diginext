# Ticket 18 — original maintenance bills

Checked coordinator integration includes feature head `12c9d6c1ed56297b1addcc03ca759b4655237536` and the [lost-acknowledgement recovery correction](ticket-18-recovery-evidence.md). All **228** integrated technical inputs match corrected digest `13a85110d7f616551a8760f1d4d22aa7682d170e6b583d0854a0fd585fabe7c6`. The original 35-case/23-candidate results below remain historical evidence for `d145`; the correction has 20 fresh affected passes and five intended recovery kills, with explicit byte/property reuse. This integration has its own exact-tree static shipping preflight; no broad live suite is repeated for identical accepted bytes. The checked queue is now 20/33, with Ticket 19 alignment next.

Complete locally on 6 November 2026 in `feat/ticket-18-original-maintenance-bill-attachments`, ready for coordinator integration. Based only on checked integration `e1c46dc49458ad7a0ba9c646885ca346fcec3794`; no push, PR, root merge or production rollout. The retained delivery record supplies the final documentation commit/tree and complete artifact manifest.

## Delivered behavior and extension contract

An image/PDF original is optional. A valid bill saves without one and can receive its original later. Creation attaches to the exact accepted bill using its creation request ID, also returned in maintenance history. If the upload fails, the form distinguishes the saved bill from an unconfirmed original, retains its fields/selection and retries without another monetary entry. Invoice corrections retain their required reason, original/prior audit, verified actor/time and precise SEK VAT-inclusive totals.

Authenticated `GET`/`POST /v1/vehicles/:vehicleId/maintenance/:billId/original` uses the immutable bill's vehicle ownership. GET returns null only when that existing bill has no original; otherwise it verifies byte length/SHA-256 and returns original bytes with attachment actor/time. POST accepts only extension and canonical base64 content, never a storage reference, path, URL or actor claim. Different-content replacement is refused; identical retries return the immutable record. Moves and invoice corrections do not change ownership or count the bill twice.

Shared `BillOriginal`/`BillOriginalContent` contracts and protected desktop `billOriginals.upload/read/open` extend all four IPC surfaces. Browse/drop paths come only through existing approved preload extraction. Main reads a bounded file handle, sends authenticated content and checks the confirmed hash/size. PDF, JPG/JPEG, PNG, GIF, WEBP and BMP use the existing 8 MiB limit and format signatures, with no currency parsing, rasterization or recompression. Privileged Storage clients remain in the service.

Reopen authorizes and verifies the exact bytes, then loads a private temporary copy in a separate sandboxed Electron window with no preload/Node/inventory authority. It blocks navigation, new windows, permissions, downloads, webviews and external network requests. Native checks open the exact PDF file, verify no preload API and confirm normal-close deletion. PNG reopen is also exercised. The renderer does not open arbitrary URLs or filesystem paths.

Migration **10** appends after released 1–9: immutable `bill_originals`, a one-per-bill FK and a private bill-owned cleanup journal with explicit table ACL, restrictive RLS and identity-sequence revocation. The journal records an intended key before provider effects. In the corrected implementation, a completion timestamp requires positive upload completion or a definitive no-write outcome; rejected promise settlement alone is insufficient because a remote write can arrive later. Cleanup refuses active or uncertain intents regardless of age, briefly locks the bill to serialize metadata commit outcomes and rechecks references. Storage I/O occurs outside those short transactions. Cleanup is bounded to its current confirmed key plus at most three old intents. Unconfirmed completion/cleanup keeps its exact private intent; age alone never authorizes deletion. Generic photo operations cannot read/delete bill-original keys.

Ticket 19 owns project-context selection/presentation and reserved migration 11. It must final-align only this checked migration 10. Shared Maintenance/server/migration-index/package integration conflicts belong to the coordinator; no Ticket 19 uncommitted bytes or worktree were used.

## Fresh qualification

The canonical release source map has **226 inputs**, digest `993d4f8d13112d9eb6207589e697ce383113ea3f5dd77dadd91fcb490e37ac9c`. Every committed technical input at `0dea51b423a4f96d341c41d47ee89debbba377a8` matches it. Against the checked 216-input base `f28a4d7e1a4a4f110ffcb50934a0a291c94a39437345d9242a3cde41cd8eec47`, 197 are unchanged, 19 changed, 10 new and none removed. Released schema/migration modules1–9 are unchanged. Reuse is byte-attributed; it is not a new whole-app score or fresh execution of every prior suite.

| Release baseline group | Fresh passing cases |
| --- | ---: |
| Original HTTP/private Storage/concurrency/migration 10 | 6 |
| Native original Browse/drop/optional/retry/reopen/authorization | 4 |
| Affected Ticket 17 maintenance HTTP/native | 11 |
| Upgrades/restart and affected photo boundary | 14 |
| **Total** | **35** |

All 23 mutation candidates executed exactly one selected real public-operation/native case. **22 non-equivalent critical mutants had their intended assertion kills; one redundant guard was explicitly classified equivalent.** There are zero unresolved survivors, uncovered candidates, invalids, executor timeouts or signals. The equivalent candidate removes the replacement guard, but the independent retained-byte check still rejects different content with 409 and the immutable unique row cannot be rewritten. Its executed case proves original bytes/audit after movement and correction. Raw `observedOutcome: survived`, hashes and the narrow critical-rule justification remain in the report. Different diagnostic wording is not counted as a kill.

Scope includes optionality, retained upload failure, independent HTTP/trusted IPC authorization, vehicle ownership, untrusted references, format/size, original byte integrity, actual provider upload/read failures, attached-object protection, retained cleanup intents, in-flight cleanup safety, provider I/O outside bill locks, generic photo isolation, immutable metadata and private table/sequence/RLS controls. Each heavy child acquired the shared flock before setup and retained it through cleanup; queue waits are separate from runtime limits. All owned fixture manifests restored empty parity. Only the approved absolute test configuration was selected; all native runs used isolated Xvfb, temporary builds/profiles/Documents and loopback services.

Actual ship-change preflights ran before every code commit with explicit safe `SHIP_CHECK`, staged branch/secret scans, type checks, desktop/service bundles, 13 parser checks, 2 workbook round trips and 9 environment checks. Documentation-only shipping verifies the unchanged exact technical tree and all release artifact hashes/leases. No repeated broad 57/59 run was used.

## TDD, review and retained development evidence

The first native RED reached the real signed-in bill form and failed `missing original bill Browse capability`. Its exact invocation payload and log are retained. Existing optional bill creation and image policies were characterized honestly. Early fixture/provider-route/status-expectation corrections and a blob viewer blocked by CSP remain developmental failures; they are not acceptance or mutation kills. An earlier count assertion expected 10 cases where the photo/upgrades group generated 14; all actual cases passed and the exact controller-only correction was retained. Fresh release 35 supersedes those preliminary baselines.

Fresh independent native Matt reviews of `e1c46dc...3340b40`: **Standards** found one P2, Storage I/O under the bill row lock; **Spec** found no material gaps or scope creep. The owner confirmed Standards' finding with a held-provider RED: invoice correction remained blocked. Moving I/O outside a short lock/recheck transaction made it GREEN and was committed in `3e40c07c10c5b4f14d2b74d7e72b0e3c68309bf4`. Its regression mutant is killed. No extra review/QA agents were launched and no fresh post-fix review is implied.

Owner lifecycle audit then found that age-only cleanup could delete bytes after actual provider success while its response was pending. A real response gate and exact owned timestamp control reproduced 409 instead of 201. Explicit completion eligibility and serialized ownership checks made that case GREEN, preserving both files; its regression mutant is killed. That fix is `0dea51b423a4f96d341c41d47ee89debbba377a8` (tree `78cea1d34b859faee35874a2b32291a3d5eecf85`). The initial vertical implementation is `3340b40ce4de2dbf4723fb57c008a84176929714`. Interrupted earlier mutation sequences and the earlier raw redundant-guard survivor remain separate historical artifacts, not the final score; no cancellation signal was counted as a kill.

## Reproduction and hashes

Use a new absolute report directory, approved test configuration and installed native tools. The mutation parent leases each child itself; do not put an outer flock around it.

```bash
export DIGINEXT_TEST_CONFIG=/home/shehanp12/Projects/test/diginext/.env.test.local
export PATH=/home/shehanp12/.cache/diginext-test-tools/usr/bin:$PATH
export DIGINEXT_ORIGINAL_REPORT_DIRECTORY="$PWD/output/testing/ticket18/qualification-new"
DIGINEXT_ORIGINAL_PHASE=baseline npm run test:mutation:bill-originals
DIGINEXT_ORIGINAL_PHASE=mutate npm run test:mutation:bill-originals
```

Canonical artifacts are under this retained worktree's `output/testing/ticket18/qualification-release`. The delivery record and full artifact manifest include every case/lease/log/source hash and final shipping evidence.

| Artifact relative to `output/testing/ticket18` | SHA-256 |
| --- | --- |
| `qualification-release/input-map.json` | `3fcaf35c67d004910cc246373d49cc7effa7f62cf21aa1f0ce388c09a3ffc4cb` |
| `qualification-release/baseline.json` | `3629c39fdf3bf64bfb5cb517c14f06a20c238a3c93f22e24abe9ba3aafce303a` |
| `qualification-release/mutations.json` | `3de3cdcaafb650d2974e462ebf165d2600f3c2edcfefe1e1c25daae9e5011c2d` |
| `qualification-release/replacement-equivalence.json` | `4e43fb74c7c2972e2591ac7d58793b964089baa45efc5fed52a57b20f90679ec` |
| `reuse-map.json` | `505c765bb29bebaf225d8a3233b2dbd983ff7fc05a522f557b6bb7970b248a53` |
| `verification-release-code-head.json` | `b107eeebc31a4c2728d402f2f18dcb2261226f72333e7cbd64a4ba2d865dc17e` |
| `preflight-cleanup-fix.log` | `5c532fe56fcbd39ede9a0a8e55b3f64e6dd3feb3f7866ca922de0cd21144f321` |
| `standards-review.md` | `1e08a192484878e1a633de89c34be152e9f2d93f1d15e91b80a3e725e08711e3` |
| `spec-review.md` | `adc878f543a59d63335136b30e04d37a5827f65de8678bfc3c5bf90520c5728f` |
| `first-red.log` | `0d7bad31e2404a39530a35e913cca43078615af4ee87fc94bf29d62cb79f521b` |
| `first-red-test.ts` | `7f541f4eb8d5dca643bac263e92cc288de69c84ef9f7b94de84dcc08bc955d74` |
| `review-lock-red.log` | `c7329a9c751aa5a1ddac25984c3a40d26a3529e057421970f4879a9b228af258` |
| `review-lock-green.log` | `8eab7d3d3b118a639da55a63678032b394d4936c18ac9f59e25fbadf632fd02d` |
| `cleanup-race-red.log` | `6e174b8357febfee48cfc54fbcfb0a93446df6cad923fce855f88651e77e09e7` |
| `cleanup-race-green.log` | `40c9209a9eca99885410e590931142240508c1371c7fda6f42966cac000404ed` |

Migration 10 module SHA-256: `8c480244cd42c39ed799d62867f4dea94089d6afc11c3b7ca511aca9b772cb06`.

## Boundary and limits

The coordinator's authorized root advanced during this work; this worker did not merge docs-only root advances mid-run, assert an unchanged root HEAD/index, or write root/other-worker files. Root protected environment deletion, AGENTS/PDF/output/private configuration and recovery references were not modified by this worker. Global completion counts/frontier releases remain coordinator-owned; no future ticket is marked complete here.

Fresh qualification is Linux Electron/Xvfb, real PNG/PDF bytes, independent Auth/HTTP and disposable PostgreSQL/private Supabase Storage. Other supported image-family policy retains existing signature logic and affected photo regressions; this is not exhaustive format/device certification. Windows/macOS installers, a newly packaged distribution, production configuration/exposure/rollout and phone camera are unqualified. Legacy workbook host civil-date behavior is unchanged; accepted Stockholm-host checks remain distinct from Ticket 15 cross-host/DST controls. Signatures establish file families, not antivirus/document certification. Normal viewer-close deletion is verified; abrupt OS/process termination can retain a private temporary copy. Interrupted intents without confirmed completion require explicit owned recovery; no orphan-existence/removal claim is inferred from an intent alone.
