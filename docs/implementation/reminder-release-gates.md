# Reminder implementation and delivery gates

On 6 November 2026 the coordinator separated local record implementation from external email setup so the user's authorized parallel implementation can continue. This is an engineering dependency refinement, not another client policy answer or completion of Ticket 29.

The seven confirmed [Ticket 29 policies](../tickets/vehicle-and-assets/29-reminder-setup-and-authority.md) settle update authority, protected accounts, Stockholm daily timing, overdue cadence, catch-up, uncertain attempts and completion/history. The sender mailbox and approved integration are unavailable; actual recipients and chosen-provider delivery qualification remain unresolved.

| Work | Gate |
| --- | --- |
| Ticket 30 local insurance and inspection records | Ticket 14 is checked; Ticket 29's record authority, protected-account and completion/history policies are confirmed. Implementation may begin in its existing isolated lane. |
| Ticket 30 software acceptance | Actual authorized and denied UI/IPC/HTTP journeys, disposable persistence, retained history, scoped critical mutations, both review axes and checked local commits/integration are still required. |
| Ticket 31 outbound integration and delivery acceptance | Checked Ticket 30 plus actual approved sender integration and privately provisioned recipients from OPEN Ticket 29. A controlled real-provider staging send requires dedicated test recipients and its applicable authorization. |
| Tickets 32 and 33 | Their existing upstream and delivery acceptance gates remain. A local capture inbox never substitutes for actual chosen-provider or hosted delivery qualification. |

All original Ticket 30 and 31 acceptance criteria remain unchecked and unchanged. Ticket 29 remains OPEN; the checked count remains **19/33**. Neither this refinement nor recorded decisions deliver software.

Ticket 30 may implement record-only capability designation, insurance details, official inspection deadlines, renewals/completions and reasoned audit history without selecting an email provider or supplying recipient addresses. Avishka alone appoints/removes the separate Reminder Maintainer capability. Kit reviewer status and ordinary account-management access do not grant it. Protected accounts retain the confirmed Avishka-or-verified-owner lifecycle rule; other ordinary-account management remains unchanged.

Trusted authority binds verified issuer and immutable subject and fails closed if unconfigured. Do not repeat the production identity lookup, infer recipients from sign-in identity, or use the production identity as a test fixture. Real customer mail stays disabled. No purchases, mailbox creation, integration activation, external deployment or customer mail are authorized.

Tests may use uniquely owned real disposable accounts and persistence, controlled clocks and an isolated capture inbox where relevant. These prove only their executed local scope. They do not prove Outlook/Microsoft 365 setup, physical hosting, recipient provisioning or real delivery. Keep all missing external inputs visible rather than choosing them silently.

The coordinator reserves append-only schema order across lanes. Implementation can proceed independently, but final composition uses only checked prerequisite commits and ordered migrations; no copying uncommitted source or dummy migration gaps. The shared heavy/live lease and local-only commit strategy still apply.
