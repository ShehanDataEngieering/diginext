# 25: Scan ordinary units from one mobile website

**Status:** Draft — breakdown and publication not yet approved.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** User stories 28, 29, 30, 31, 34, 35, 36, 37, 38, 42; Interview Q1, Q2, Q3, Q18, Q19, Q20, Q23, Q26, Q27.

## What to build

Open one signed-in mobile website on Android or iPhone to select a project, scan known ordinary assets and save assignments online.

## Acceptance criteria

- [ ] Provide one responsive website over HTTPS for iPhone Safari and Android Chrome; choose and document the web framework, hosting and minimum tested browser versions. Separate native packages and app-store distribution are outside this phase.
- [ ] Handle camera permission and release the camera when leaving the scanning page. Use a cross-browser QR/barcode decoder path when the browser-native BarcodeDetector API is unavailable; verify the agreed code formats.
- [ ] Sign in with existing staff accounts and call the real authenticated service; keep privileged credentials off the phone.
- [ ] Select a project once, decode the agreed camera QR/barcodes to existing Serial/IDs and keep the project selected after success.
- [ ] Show the current project and confirm cross-project transfers; make ordinary condition photos optional.
- [ ] Report success only after assignment/evidence save; handle no internet, denied camera access, failed writes, retries and conflicting assignments without false success or duplicate moves.
- [ ] Keep quantity-only workflows on desktop; do not implement a provisional mobile registration/skip policy for unknown codes or allow valuable-unit checks to be bypassed before the next slice.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Automate the real mobile website/service/persistence known-code journey with controlled camera fixtures, plus actual iPhone Safari and Android Chrome camera checks over HTTPS. Exercise denied/revoked camera access and absent native barcode detection. Mutate identity lookup, transfer confirmation and false/double success.

## Blocked by

- 10 — Search Item Units and transfers by Serial/ID.
- 12 — Record every Item Unit move as a dated Project Stay.
- 23 — Confirm scanner formats, connections and QR label layout.
