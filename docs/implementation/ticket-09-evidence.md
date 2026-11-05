# Ticket 09 — Public-only desktop and access boundaries

Implemented and checked locally on the isolated `feat/ticket-09-public-only-desktop` branch from checked `e9cd36c19ed212c04850303d001bffe6fbcb3091`. Public-only startup/package checkpoint `0684b09` passed its exact staged-input shipping preflight, then checked composition `f25f9607cf2eac436e1850a7da0995b7e8cc4d5b` was merged with `--no-commit`. The merge was clean. Migration 6 follows unchanged released migrations 1–5. No production configuration, data or policies are changed.

The native startup tracer initially timed out waiting for a window. Its diagnostic replay captured the actual main startup exception requiring `DATABASE_TYPE`, `POSTGRES_CONNECTION_STRING` and `SUPABASE_SERVICE_ROLE_KEY`; this qualifies a configuration failure, rather than counting the original timeout as a behavioural assertion. The same tracer then opened the real Sign In UI with only public runtime settings. One intermediate GREEN attempt failed at build-time service-origin configuration and remains separate.

The first Linux Electron unpacked-package characterization passed sign-in, real inventory creation, private photo upload/read, workbook export/reopening with the original image bytes, and Settings account reads through the real service/provider. It verified `app.isPackaged`, absent private main environment values and scanned actual package files/ASAR bytes for selected private values and a synthetic packaging trap. This first pass is not final acceptance or evidence of Windows NSIS/macOS DMG availability.

Disposable inspection found only `public, graphql_public` exposed through PostgREST; the uniquely owned schema returned PGRST106. Its schema/client table grants were absent, nine of eleven application tables lacked RLS, and the photos bucket was private with no `storage.objects` policies. A denied unknown Data API profile is not RLS proof. A separate existing-row positive control, under `anon` and `authenticated` with grants confined to the owned schema, then genuinely failed the post-upgrade read-denial assertion. Migration 6 is reserved for the deliberate application-table policy; released migration 5 belongs to Ticket 15 and is preserved.

Ignored RED/GREEN and inspection artifacts are under `output/testing/ticket09/`. Final qualification is recorded below; earlier artifacts remain separate.

The original checked root input digest was independently reconstructed from Git objects: 182 inputs, `bd7051a99c968e8f3f952edf7339a667408d9fc3ac5bd264c02344f7585bf4f1`. The first combined candidate has 190 inputs, digest `b2f5bcfac0b1e71048fff4e550f8be97aa8f2b6fad55880b78251be5e121b80f`: 169 checked root inputs are byte-identical, 13 intentionally changed and eight added. The retained account-capability, vehicle-domain and workbook-domain source/test bytes match the checked composition. The complete path/hash proof is ignored under `output/testing/ticket09/retained-root-byte-proof.json`.

One initial consolidated runner attempt failed in its lease wrapper before tests/fixtures started; it is infrastructure failure, not product RED, baseline acceptance or mutation evidence. Its original report/log remain separate. The corrected fresh run is versioned `combined-acceptance-v2`.

## Combined acceptance

The fresh final baseline passed **28/28 cases**, with zero failures, skips or cancellations. Five separately leased groups cover:

- 17 public-boundary cases: native startup and actual Linux unpacked application, all 13 inventory targets and real stored evidence, public configuration selection, nine environment-routing cases and two executable service-startup cases.
- Five PostgreSQL upgrade/restart/rollback/concurrency cases, with ledger expectations extended only by version 6. The native fixture is prepared before trusted migration setup; main no longer performs the upgrade.
- Two account-capability/native Settings lifecycle cases, including real provider outcomes and the service-owned responsible-person bridge.
- One native account-based vehicle transfer/retry/persistence/authorization journey with the new private policies active.
- Three actual native workbook journeys: import, closeout/handover report and project export/append/blank template with original media.

The policy test qualifies every named table exists, then checks denied direct reads under both client roles after upgrade. Its owned legacy fixture supplies an existing row and permissive grants/policy as positive controls. It separately restores item-table grants and proves RLS still hides the row, changes/deletes no rows and refuses insertion. Sequence access is also denied. The private Storage test uploads a real owned object through authenticated service, confirms original bytes, attempts direct public-key and signed-in reads/list/upsert/deletion, and reconfirms preserved service-readable bytes. No nonexistent endpoint rejection is counted as RLS proof. Only owned objects/grants are changed; Data API exposure and shared Storage policies are untouched.

The actual Linux Electron application reported `app.isPackaged === true` and no database/service-role values in main's environment. Native sign-in, inventory UI writes, photo IPC/HTTP/Storage, workbook file reopening/media and Settings/provider reads succeeded using public-only client configuration. It is a **guarded test-mode unpacked package**, built by the actual electron-builder configuration with the existing Linux Electron runtime and a real injected trusted service. It does not qualify a production deployment or Windows/macOS installer. Both archive resources and actual ASAR extraction were scanned: **81 packaged files plus 10,632 extracted files**, zero environment files and zero selected privileged-value/canary hits. The accepted package and full extracted-file hash map are retained under ignored `combined-acceptance-v2/accepted-package/`.

## Scoped mutations

All **8/8** declared critical regressions were killed by their intended existing assertions: full environment resource inclusion, private values crossing the public build allowlist, renewed private startup requirements, accepting a service key as public configuration, missing table-grant revocation, missing sequence revocation, disabled RLS and replacing the restrictive client policy with a permissive one. There were zero survivors, timeouts, invalid accepted runs, uncovered selections or equivalent exclusions. Every mutant selected exactly one case and had a unique verified anchor, original/mutated source hashes, test hash via the full input map, intended failure criterion and log/lease hash. This is a scoped rule check, not a whole-application score.

The six existing synthetic trusted-environment routing mutants also passed in the green checkpoint preflight against the same unchanged trusted-loader/routing-test bytes. Their original seventh renderer-leak responsibility is now represented by the actual packaged private-value mutant above; no seven-of-seven legacy result is invented. Checked vehicle/workbook domain evidence remains separate, justified by the complete unchanged-input map rather than replaying or adding it to these eight kills. The previous host-local legacy workbook date limitation remains; no timezone fix or blanket Honolulu replay occurred.

Each heavy baseline/selected mutation child acquires the shared absolute lock before setup and retains it through finally cleanup. The parent holds no outer lock. Queue wait and execution duration are separate in the lease records. The final audit verified all five baseline groups, eight selected failures, log/lease hashes, expected counts and empty owned fixture manifests. The original runner infrastructure failure is preserved and excluded from acceptance totals.

## Standards

Fresh independent native read-only review compared checked `f25f9607cf2eac436e1850a7da0995b7e8cc4d5b` to frozen tree `2662be3d2c39ad0a44d80b55c7f5ba45c5644e99`: **0 hard documented-standard breaches and 0 material smell findings**. It confirmed retained renderer/preload/service boundaries, unchanged released migrations and preserved account/vehicle capabilities. No reviewer edits, builds, tests or live actions occurred.

## Spec

The independent native Spec review of the same frozen tree reported **0 material findings** after the complete Ticket 09/testing specification and baseline/resource evidence. Windows NSIS/macOS DMG limitations and then-pending parent mutation/final-publication gates were explicit. The completed eight-mutant audit now satisfies that gate. No additional review rounds or agents were used. Final closing prose changes no tested technical bytes.

## Artifacts and shipping

The final technical input digest is `b2f5bcfac0b1e71048fff4e550f8be97aa8f2b6fad55880b78251be5e121b80f` (190 inputs). The inspected original checked root digest and 169 unchanged/13 changed/eight added path hashes remain in the retained-byte proof. Important ignored artifacts under `output/testing/ticket09/`:

| Artifact | SHA256 |
| --- | --- |
| `combined-acceptance-v2/report.json` | `5dd0590801c73b6b1109b92dcef8f42d61849bbd74e62905657577f9ac7c6538` |
| `combined-acceptance-v2/input-map.json` | `d7baf3515bd64d9fb8207e4cf812aa68d712c6f689780f3c85bf4e830793d057` |
| `combined-acceptance-v2/accepted-package/resources-manifest.json` | `0914557013234cf84d5f1801a44611ea0184945113b4ae6155a0ed3a89e258b5` |
| `combined-acceptance-v2/accepted-package/linux-unpacked/resources/app.asar` | `ba868339980c5cd5d568ad3d208d8e4f00e9732bf3e81c8d8701464740bfab7a` |
| `combined-acceptance-audit.json` | `dbf56abf888ddf0ede3d7accc475a617ec94ffb4ff05905638263fd73a7980f5` |
| `two-axis-review.json` | `688e353be036e53f76e0f390108ce6825f9470ad668e2dfe9c393234fd915093` |

The explicit SAFE SHIP_CHECK checks exact staged technical bytes against the accepted map, every acceptance artifact, branch/staged-diff/private-value scans, types, separate desktop test-mode and service builds, parser13, sample2, environment9 and public configuration2. Each heavy check obtains the same lease. Final commit/tree, closing document hashes and preflight hashes are pinned after commit in the ignored delivery manifest to avoid self-referential hashes here. No root integration, master merge, push, PR, deployment, paid plan change or customer/invitation mail is performed.

Trusted-runtime secret provisioning is documented in README and the architecture note. The chosen disposable schema/exposure and Storage proof do not establish production exposure or an audit of an old distributed installer; no pre-existing root release/dist artifact was available. Linux has neither Wine nor hdiutil available here; Windows NSIS and macOS DMG were not built or run. Future application tables must carry their own deny-by-default policies; this migration's 13-table proof is not automatically extended to Ticket 12's future history tables.

## Checked root integration

The coordinator integrated checked head `c94c9795510e99eaf13eda6e816b32ed5b680b1f` (tree `3f005db1c0acd8c9d436f8c607705cb084abfcdc`) into `feat/new-requirements` from checked base `f25f9607cf2eac436e1850a7da0995b7e8cc4d5b` using a local no-fast-forward merge. All190 technical inputs remain the accepted `b2f5bcfac0b1e71048fff4e550f8be97aa8f2b6fad55880b78251be5e121b80f`; only three closing status/evidence documents differ. The separate ship-change integration preflight verifies all652 delivery artifact hashes, exact staged technical inventory,28 passing case counts,8 intended critical mutant transformations and failure evidence, zero material review findings, accepted Linux ASAR and81 retained package-resource hashes,10,632 extracted hash entries pinned to that accepted archive, append-only migration6 and protected root artifacts. It does not re-extract resources or repeat live acceptance. The integration hash, preservation snapshots and preflight records are retained under ignored `output/testing/coordination/ticket09-integration/`. Ticket12 may align this checked migration6 before appending7 and must protect its own future tables. Existing Windows/macOS, production and workbook-timezone limitations remain unchanged.
