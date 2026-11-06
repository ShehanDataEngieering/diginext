# 23: Confirm scanner formats, connections and QR label layout

**Status:** Open — partial answers recorded on 6 November 2026; hardware selections and acceptance access remain outstanding.
**Type:** Client/setup decision.
**Proposed triage:** needs-info; this partial documentation release does not close the decision or release dependent implementation.
**Coverage:** User stories 31, 32, 33; Interview Q19, Q22, Q27.

**Current implementation sequencing:** The coordinator's [bounded phone-software release](../../implementation/phone-release-gates.md) permits Ticket 25 to implement confirmed website/QR/service behavior locally. It does not resolve any hardware input, release Ticket 24, waive actual phone-camera checks or mark either Ticket 23 or 25 complete. Earlier statements about dependent implementation being unreleased describe those partial-answer checkpoints; final acceptance blockers remain.

## What to build

Record the physical scanner and printing inputs needed for an interoperable desktop/phone scanning workflow.

## Recorded answers — 6 November 2026

The coordinator's full local record is `output/testing/coordination/ticket23-confirmed-answers.json`. These are the human's exact responses, including spelling:

| Question | Exact answer | What it establishes |
| --- | --- | --- |
| Which handheld scanner model and connection will staff use with the desktop app—for example, a USB scanner that types like a keyboard? If it has not been chosen yet, say so. | “no yet decieded” | Scanner model, connection and input behaviour are not selected. The example in the question is not approval of USB HID or keyboard input. |
| Which printer and label dimensions will staff use for the QR labels? If these are also undecided, say so. | “undecied” | Printer and label dimensions are not selected; no print layout or purchase is approved. |
| Which iPhone and Android phones are available for testing the mobile website’s camera scanning? Please give models and browsers if known, or say that none are available yet. | “normal google browser it shoud work for avg phone normaly use” | An intended Google-browser target on ordinary phones, reasonably interpreted as mobile Chrome on Android/iPhone and normal mobile screens. No specific device, version, minimum browser version or test access was supplied. |

Preserve the existing one responsive HTTPS website requirement and iPhone Safari plus Android Chrome acceptance, adding Chrome on iPhone where available. This is an intended, untested target; it does not replace Safari with Chromium-only coverage or prove support for every phone. A cross-browser QR/barcode decoder fallback is still required when native BarcodeDetector is unavailable.

The prior specification already requires QR labels encoding the existing Serial/ID with that same ID readable as text, with no second identifier. Handheld scanners stay on desktop, phone scanning uses cameras, and quantity-only equipment stays manual on desktop. These contracts do not select additional barcode symbologies, scanner input terminators, a printer, label dimensions or the readable-text position/layout.

## Outstanding inputs and acceptance limits

- Actual scanner model, connection, input behaviour/terminators and any additional barcode formats.
- Actual printer, label dimensions and agreed readable Serial/ID placement/printing layout.
- Representative Android/iPhone models and browser versions, minimum tested versions, and arranged access to phones, scanner, printer and labels for actual acceptance. Physical access/testing remains unarranged.

The read-only device inventory on 6 November 2026 reported only this local host, no devices or external hosts, unavailable iOS simulators because macOS/Xcode is absent, and unavailable Android emulators because the Android SDK was not found. This records local test capacity only; it says nothing about whether client phones exist or are suitable. No actual camera, handheld-scanner or print/scan acceptance has occurred.

Ticket 23 remains open/needs-info. Tickets 24 and 25 retain their blockers and unchecked implementation criteria; these answers do not authorise their final release or software acceptance. Unknown-code policy is separate [Ticket 27 (client Q21)](27-client-q21-unknown-code-decision.md): actual client/team confirmation on 6 November 2026 selects A, show Asset not found, skip and continue with the selected project preserved; registration stays on desktop. This supersedes Shehan’s earlier provisional preference and does not resolve any hardware input or acceptance limit above. Ticket 28 remains blocked by Ticket 25 with all implementation criteria unchecked. The coordinator continues gathering inputs one at a time; this lane starts no parallel interview or purchase.

## Acceptance criteria

- [ ] Identify the desktop handheld scanner model/connection/input behaviour and the QR/barcode formats to support.
- [ ] Record representative iPhone/Android devices and browser versions for mobile-website camera/decoder acceptance.
- [ ] Confirm printer, label dimensions and readable Serial/ID placement.
- [ ] Keep the existing Serial/ID as the encoded identity; do not introduce a second scanning identifier.
- [ ] Keep handheld scanners on desktop and phone scanning on cameras for the first version.
- [ ] Arrange access to representative hardware and labels for acceptance without authorizing a purchase in this decision ticket.
- [ ] Record the confirmed inputs and keep unknown-code policy separate in the explicit Q21 ticket.

## Blocked by

No prerequisite ticket. Completion still requires the outstanding hardware selections, representative devices/versions and arranged acceptance access above; the partial browser-target answer does not resolve them.
