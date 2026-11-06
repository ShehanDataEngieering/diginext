# Ticket 18 — lost upload acknowledgement recovery correction

Coordinator-owned checked integration includes final feature head `12c9d6c1ed56297b1addcc03ca759b4655237536` (tree `8800fde96bed198994c27b4815d27c43274a1b8a`) with all 228 accepted technical bytes unchanged. The coordinator independently verified all 49 recovery artifacts and 184 original artifacts, both qualification reports' actual case counts, intended mutation assertions, exact transformations, per-child lease/cleanup records and the four reused property slices. A separate exact-tree shipping preflight protects the root's later checked policies and local artifacts. The original redundant-guard raw survivor remains a narrow critical-preservation exclusion, not global API equivalence or a new kill. Windows/macOS/production/phone and explicit operator reconciliation of uncertain writes remain outside this local acceptance.

Checked local follow-up to `d145536b908a509166cc1e39d8d5578c0ae0ae04`, before coordinator integration. The implementation fix is `4e6ff2c5a4f738a3b681116c95c254da8d786679` (tree `1933310713e495d6af7eb14e3df174510d4849ab`). No new agents/threads, root writes, Ticket 19 bytes, push, PR or production action were used. The original delivery SHA-256 `a489ff84bcbe9ec3059327f3302bf431084450cf8c9c28532a40efcdcf4630f1` and all 184 original artifact hashes remain unchanged. Original 35-case/23-candidate outcomes remain evidence for `d145`, not a claim that those exact runs used this corrected source.

## Reproduction and actual RED

A loopback HTTP gateway captures the application's actual outgoing private upload key, authentication headers and exact PDF bytes. It destroys the real response connection and retains that request without forwarding it. All other provider reads/deletes forward normally. Only after the real application returns safe 503 and public bill/attachment reads prove no false save does the gateway forward the same retained bytes/authentication to real private Supabase Storage.

The RED event order was: capture → response connection destroyed → real DELETE completed → application 503 → public no-save verified → late provider forward → real provider 200 → exact late PDF bytes read. The private exact intent was absent. The assertion `late acknowledged-loss original must retain its exact unconfirmed recovery intent` failed. This was an application bookkeeping defect, not an infrastructure timeout or fabricated response. SQL inspects only this run's exact private recovery intent; public HTTP is the bill/attachment-state oracle. Finally releases/awaits the real late write before removing only captured owned objects/accounts/schema, including when RED has lost its intent.

## Minimal correction

Private object upload errors now carry server-only completion knowledge: no object upload started, definitive authentication rejection, or unconfirmed outcome. A network/response-parse failure, server failure or conflict is not evidence of remote completion. The bill service sets its completion flag false before submitting bytes, and only restores it after confirmed success or a known no-write result. An unconfirmed attempt never sets `ready_at` or deletes/forgets its exact intent merely because the awaiting call settled.

The existing completion eligibility, held-response safety and short bill-lock/reference checks remain necessary and unchanged. Confirmed writes that fail metadata persistence still receive exact bounded cleanup; no-upload/idempotent paths remain supported. The provider's actual authentication rejection in this test project is the legacy envelope HTTP 400 / `AccessDenied` / statusCode 403. That narrow coded rejection is recognized alongside actual 401/403 responses. Generic 400 responses are not promoted to completion. The existing provider/DB-rollback/retained-cleanup assertions were kept unchanged and passed after this distinction. See [Supabase's documented error codes](https://supabase.com/docs/guides/storage/debugging/error-codes).

The GREEN gate verifies safe 503, no public false attachment, unchanged bill facts/audit, actual late Storage bytes and an exact retained intent with `ready_at = null`. It then ages that owned intent and performs a new confirmed upload: retry succeeds without another bill, while the uncertain old intent and old bytes remain intact. A successful earlier DELETE is never treated as proof that a delayed request cannot write later.

No migration delta is required. Unreleased migration 10 remains byte-identical, SHA-256 `8c480244cd42c39ed799d62867f4dea94089d6afc11c3b7ca511aca9b772cb06`; released 1–9 are unchanged. Ticket 19 remains at coordinator-owned alignment until the corrected checked 18 integration tip.

## Current qualification and honest reuse

The corrected source has **228 technical inputs**, digest `13a85110d7f616551a8760f1d4d22aa7682d170e6b583d0854a0fd585fabe7c6`: 222 unchanged, 4 changed, 2 new relative to `d145`'s 226 inputs. Changed existing inputs are the two service modules, package script registration and compatibility anchors in the original mutation controller. The new inputs are the real gateway case and scoped recovery controller.

Fresh affected baseline: **20 passes** — seven original/recovery HTTP cases, four actual Electron/preload/IPC/native cases and nine shared-photo cases. All existing original HTTP, retained-form/native, confirmed-cleanup and metadata-ownership assertions remain in place. Five fresh scoped mutants were killed by their intended assertions: unconditional readiness after settlement, treating an uncertain provider error as definitive, aging an unknown intent into deletion, losing confirmed-upload completion knowledge, and ignoring provider upload errors. No timeouts, signals, invalids, uncovered candidates or survivors were counted as kills.

The earlier 11 maintenance and 5 upgrade/restart outcomes are reused only with recorded byte/property proof. Their engine, UI/client/audit, DB adapter/schema and migration inputs are byte-identical. The original service's request validation/read policy, cleanup lock/reference implementation, confirmed metadata transaction and private-store read/remove blocks also have exact before/after slice hashes. All affected original HTTP/native/photo paths were run fresh. No combined old/new whole-app score or broad 59 repeat is claimed. The original replacement-guard equivalent remains narrowly about critical byte preservation; it is not a global API-equivalence claim or a manufactured wording kill.

Every heavy child acquired the shared lease before setup through cleanup, using only the approved absolute test configuration and owned ephemeral services/resources; native checks used isolated Xvfb. Queue wait is separate from runtime limits. Actual ship-change preflight passed type checking, desktop/service builds, the safe offline checks, branch/staged-secret scans and exact source/artifact verification. No additional review agents were requested; this is the bounded owner correction from coordinator audit.

## Reproduction and retained hashes

Use a fresh absolute report directory. The parent locks each child separately; do not put an outer flock around it.

```bash
export DIGINEXT_RECOVERY_REPORT_DIRECTORY="$PWD/output/testing/ticket18-recovery/qualification-new"
DIGINEXT_RECOVERY_PHASE=baseline npm run test:mutation:bill-original-recovery
DIGINEXT_RECOVERY_PHASE=mutate npm run test:mutation:bill-original-recovery
```

The controller selects `/home/shehanp12/Projects/test/diginext/.env.test.local` explicitly. Canonical follow-up artifacts live under this retained worktree's `output/testing/ticket18-recovery`; its new delivery/manifest record supplies final head/tree and every artifact hash. Earlier failed probe/type-check diagnostics remain separate, with no acceptance or kill inferred from them.

| Follow-up artifact | SHA-256 |
| --- | --- |
| `red.log` | `3b13e3f278059751bbb69a2ad3dec34abbb3f6475c35875aed0876c5ecea221a` |
| `red-ordering.json` | `98df7850eabe860f57924a3a1ead23cf54bf2a07cf9be2917b857632b7a86a4f` |
| `red-test.ts` | `0778a97579ddd886f780cd2169efc1fb9cd303bded760f7b97d10293dbad3d13` |
| `green.log` | `3a66554511a1dac479be8d99f1b8bd191a782c7e867fe1e5442a313263667117` |
| `green-case/lost-ack-ordering.json` | `266003b3556150ee57750819a957f685651091af4e509ad615583286cbf11229` |
| `targeted-green2.log` | `c62f24efe60f4d1833fbb9b8ed3d05d923588461706ca4533e8eafc64b4fc939` |
| `auth-rejection-codes.json` | `381877d9491ff7c3856fb3cf5071b8523951895753d895f562ba146cc5e66488` |
| `qualification/input-map.json` | `49716939ab270f03e7a1a1b0ccb14076cc5c61737b08c8bc651df40cae06c830` |
| `qualification/baseline.json` | `5edd578c021958ec1854819b1396a3d218661e757b1d11b1cc82e183a767f5ef` |
| `qualification/mutations.json` | `78834f6334dd76bd0f3eff99580ffc9342408a87072783e74a2618436898cd5c` |
| `delta-reuse-map.json` | `0dbdd8f1c67fe5c6827eb34c47f283da79b0e61c0c13d25e8514b99ec6b6e512` |
| `preflight-code-final.log` | `ec0f42f8d53e2e6eb357e610acdbd3c4081615babf8d1abe19af48a5c2a49bc1` |

## Limits

Fresh coverage is Linux Electron/Xvfb, independently authenticated HTTP, disposable PostgreSQL/Auth and real private Storage. This does not qualify Windows/macOS installers, new packages, production deployment/configuration or phone camera. Unconfirmed remote writes remain private recovery intents until explicitly reconciled; elapsed time, promise rejection and a pre-write DELETE acknowledgement never prove absence or justify forgetting them. Viewer crash-copy and other original platform/retention limitations remain as recorded in the preserved original evidence. The worktree is retained and integration remains coordinator-owned.
