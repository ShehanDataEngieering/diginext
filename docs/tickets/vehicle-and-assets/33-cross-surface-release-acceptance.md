# 33: Verify the complete desktop, phone and reminder release

**Status:** Draft — breakdown and publication not yet approved.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** Cross-cutting delivery and verification.

## What to build

Demonstrate the agreed vehicle/asset scenarios across desktop, phones, printed labels and hosted reminders before release sign-off.

## Acceptance criteria

- [ ] Run the agreed real end-to-end journeys covering vehicle/project stays, mileage, VAT-inclusive bills/attachments, project context, valuable-kit holds/corrections and original handover exports.
- [ ] Verify the HTTPS scanning website on iPhone Safari and Android Chrome, including camera permissions and a decoder path without native BarcodeDetector support; verify the agreed handheld scanner and a printed-label round-trip, including the confirmed Q21 path.
- [ ] Demonstrate advance and overdue reminder behaviour with the desktop closed, using controlled test dates/recipients and the chosen provider.
- [ ] Verify a packaged app uses public-only configuration and anonymous clients cannot bypass protected service or data-access boundaries.
- [ ] Verify the phone website's browser bundle also contains public configuration only. Native mobile builds are not required; optional PWA installation must not imply offline scanning or browser-based reminder scheduling.
- [ ] Collect the feature-slice TDD and scoped mutation reports, explain all surviving/uncovered/equivalent outcomes, and do not substitute the sample generator's six mutants for feature coverage.
- [ ] Record type/build and migration-upgrade results, deployment/rollback runbook, evidence-retention checks and any unsupported device/provider checks honestly.
- [ ] Leave production deployment, paid-plan changes, hardware purchases and real customer-mail enablement to the separately authorized rollout; do not mark client decisions complete without their answers.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Use the actual cross-surface acceptance matrix rather than mocks of successful application flows. Reuse the passing slice suites; broaden only for release-specific gaps and reproduce/repair any failures using TDD.

## Blocked by

- 09 — Ship public-only client configuration and verify data access boundaries.
- 18 — Attach an original photo or PDF to a maintenance bill.
- 19 — Show vehicle bills during each Project Stay.
- 22 — Review held kits and record evidence corrections.
- 24 — Print QR labels and scan units on desktop.
- 26 — Capture valuable-kit evidence in the mobile website.
- 28 — Implement the client-confirmed unknown-code outcome.
- 32 — Repeat weekly overdue reminders until completion.
