# Vehicle and asset ticket breakdown

**Status:** Local implementation in progress, 6 November 2026. No GitHub issues or labels have been created.

**Current phone frontier:** Ticket25 bounded LOCAL software is checked-integrated with checked21 safety composition. Ticket28 bounded unknown-code software is also checked-integrated:7 fresh dedicated cases,12 fresh checked25 regressions and12 intended mutation kills. See [unknown-code integration evidence](../../implementation/ticket-28-integration.md). Tickets25/28 remain incomplete;26 bounded valuable-evidence software continues under the [phone release gates](../../implementation/phone-release-gates.md). Ticket23 stays OPEN; final actual device/browser/camera/hosting gates,24 hardware inputs and33 physical acceptance are unchanged. These bounded phone scopes add no completion; the current count is **23/33** after Ticket 30.

**Current reminder frontier:** Ticket 30 is checked and integrated locally, with ordered migration 13, independent kit/reminder account-effect protection and insurance/inspection history. See [integration evidence](../../implementation/ticket-30-integration.md). Ticket 22 may now compose its reserved 14. Under the [explicit local-worker refinement](../../implementation/reminder-release-gates.md), Ticket 31 may implement scheduling/outbox/capture-inbox software in its existing lane; final hosted/provider acceptance stays blocked. Ticket 29 stays OPEN for actual sender/integration, private recipients and chosen-provider delivery. No local capture proves real email delivery. Current checked count: **23/33**.

Prepared from the [feature specification](../../specs/vehicle-and-asset-management.md), [domain glossary](../../../GLOSSARY.md), [testing strategy](../../specs/testing-strategy.md) and [code-review context](../../review-context.md). Implementation is authorised locally. Deployment and tracker publication are outside this request.

**Proposed tracker:** GitHub Issues in `ShehanDataEngieering/diginext` (a public repository). Issue bodies are self-contained and exclude private transcripts, environment values and recipient configuration.

**Proposed labels:** the standard Matt Pocock vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. The 27 implementation tickets use `ready-for-agent`; the two remaining open decision tickets (23 and 29, both with partial answers) use `needs-info`. Decision Tickets 11, 16, 20 and 27 are complete locally. An eligibility label never overrides open blockers. Tracker setup is not yet written or applied; confirm this target/vocabulary or run `/setup-matt-pocock-skills` before publication.

Use native GitHub blocking edges if available, with explicit blocking references as the fallback. There is no existing parent/source issue to close or modify. Source files are committed on the local integration branch; issue bodies must still carry their own acceptance criteria until publication supplies actual public links. These local ticket numbers are not GitHub issue numbers.

## Proposed numbered breakdown

1. **[Run existing inventory journeys in a guarded disposable environment](01-disposable-end-to-end-environment.md)**.
   **Blocked by:** None. **Delivers:** Run a repeatable signed-in desktop inventory journey against disposable services, with protection against accidentally using production.

2. **[Upgrade existing inventory through versioned PostgreSQL migrations](02-versioned-postgres-upgrades.md)**.
   **Blocked by:** 01. **Delivers:** Start the app against an existing inventory database and upgrade it once without losing data or rerunning historical changes.

3. **[Enforce sign-in at every protected desktop operation](03-authenticated-desktop-operations.md)**.
   **Blocked by:** 01. **Delivers:** Protect inventory, photo, import and export actions before sign-in, after sign-out and when a session expires.

4. **[Serve a signed-in dashboard through a trusted backend](04-trusted-service-first-journey.md)**.
   **Blocked by:** 03. **Delivers:** Open the dashboard from the desktop using the existing staff identity while the database and privileged credentials remain behind a trusted service.

5. **[Move catalogue and project assignment actions behind the service](05-service-inventory-project-actions.md)**.
   **Blocked by:** 04. **Delivers:** Create and edit Items, Item Units and Projects, and move units between projects through the trusted service.

6. **[Move photo and gallery workflows behind the service](06-service-photo-workflows.md)**.
   **Blocked by:** 04. **Delivers:** Upload, view and manage inventory photos through authenticated services without distributing privileged storage access.

7. **[Move workbook imports and handover workflows behind the service](07-service-workbook-and-handover-workflows.md)**.
   **Blocked by:** 05, 06. **Delivers:** Import a project workbook, reconcile its movements and complete/export a handover through trusted application operations.

8. **[Move account-management actions behind the service](08-service-user-management.md)**.
   **Blocked by:** 04. **Delivers:** Manage existing staff accounts from Settings without packaging privileged Auth credentials.

9. **[Ship public-only client configuration and verify data access boundaries](09-public-only-installer-and-access-boundary.md)**.
   **Blocked by:** 07, 08. **Delivers:** Start a packaged desktop app with public configuration only and prove privileged inventory access is confined to trusted infrastructure.

10. **[Search Item Units and transfers by Serial/ID](10-serial-and-transfer-search.md)**.
   **Blocked by:** 03. **Delivers:** Find the intended physical unit and its movements using its visible ID, together with the existing project filter.

11. **[Confirm movement dates, mileage and assignment-person rules](11-movement-entry-decisions.md)** — decision.
   **Blocked by:** None. **Delivers:** Record the remaining movement-entry decisions so historical stays and handovers can be implemented consistently.

12. **[Record every Item Unit move as a dated Project Stay](12-complete-unit-project-stays.md)**.
   **Blocked by:** 02, 07, 11. **Delivers:** Follow complete unit assignment history regardless of whether a move came from editing, bulk transfer, import or project closeout.

13. **[Preserve handover evidence and completed exports](13-historical-handover-evidence.md)**.
   **Blocked by:** 02, 07. **Delivers:** Reopen a completed handover and its workbook after units move away, retaining the recorded evidence.

14. **[Register vehicles and open their detail records](14-vehicle-register-and-details.md)**.
   **Blocked by:** 02, 04. **Delivers:** Open Vehicles above Settings, register a vehicle and select it to view its saved registration, type and owner.

15. **[Assign vehicles to projects with mileage and Project Days](15-vehicle-project-stays-and-mileage.md)**.
   **Blocked by:** 11, 14. **Delivers:** Hand a vehicle to a project, return or transfer it with displayed mileage, and review its stays from both vehicle and project views.

16. **[Confirm maintenance currency and date-based project context](16-maintenance-accounting-decisions.md)** — decision-complete, 6 November 2026.
   **Blocked by:** None. **Delivers:** Record confirmed cost-entry and date-based project-context choices without changing vehicle ownership of maintenance bills.

17. **[Record vehicle-owned maintenance bills and VAT-inclusive totals](17-vehicle-maintenance-bills-and-totals.md)**.
   **Blocked by:** 14 (complete), 16 (decision-complete). **Readiness:** ready locally; coordinator owns checked integration/release to implementation. **Delivers:** Enter maintenance work against a vehicle and see its complete bill history with yearly and overall totals including VAT.

18. **[Attach an original photo or PDF to a maintenance bill](18-original-maintenance-bill-attachments.md)**.
   **Blocked by:** 06, 17. **Delivers:** Optionally attach and reopen an original maintenance invoice image or PDF from its vehicle-owned bill.

19. **[Show vehicle bills during each Project Stay](19-vehicle-bills-in-project-context.md)**.
   **Blocked by:** 15, 17. **Delivers:** From a project's vehicle context, see stay days and maintenance that occurred during its historical stay, with access to all vehicle bills.

20. **[Confirm valuable-kit checklists and review authority](20-valuable-kit-review-decisions.md)** — decision-complete locally, 6 November 2026.
   **Blocked by:** None. **Delivers:** Seven confirmed kit policies, including the narrow protected-account lifecycle exception, plus the coordinator’s private configuration confirmation. No software acceptance; checked root integration remains coordinator-owned.

21. **[Track valuable units with movement checks and review holds](21-valuable-unit-condition-and-holds.md)**.
   **Blocked by:** None locally; 12, 13 and decision-complete 20 are satisfied. **Readiness:** checked and integrated locally; see [evidence](../../implementation/ticket-21-evidence.md). **Delivers:** Mark individual units valuable, see their project days, and record required kit evidence when they move or return.

22. **[Review held kits and record evidence corrections](22-review-holds-and-evidence-corrections.md)**.
   **Blocked by:** 21. **Delivers:** Let Avishka and designated reviewers resolve a held kit while preserving its original evidence and any later correction.

23. **[Confirm scanner formats, connections and QR label layout](23-scanner-and-label-inputs.md)** — open/needs-info; partial answers recorded, 6 November 2026.
   **Blocked by:** No prerequisite ticket; actual hardware selections, representative devices/versions and acceptance access remain outstanding. **Delivers:** Record the physical scanner and printing inputs needed for an interoperable desktop/phone scanning workflow. The intended ordinary-phone browser target is untested and does not finally release Tickets 24/25.

24. **[Print QR labels and scan units on desktop](24-desktop-qr-labels-and-scanning.md)**.
   **Blocked by:** 10, 21, 23. **Delivers:** Print a readable QR label for an existing unit and use a desktop scanner to assign successive units to a selected project.

25. **[Scan ordinary units from one mobile website](25-phone-sign-in-and-known-unit-scanning.md)**.
   **Local readiness:** bounded software implementation released; 10/12 checked and existing QR/website/service requirements confirmed. **Final acceptance blocked by:** 23 device/format/access inputs and physical camera checks, plus checked 21 composition for trusted valuable/hold enforcement. **Delivers:** Open one signed-in mobile website on Android or iPhone to select a project, scan known ordinary assets and save assignments online.

26. **[Capture valuable-kit evidence in the mobile website](26-phone-valuable-kit-evidence.md)**.
   **Blocked by:** 21, 25. **Delivers:** Use the mobile website to scan valuable units and capture required condition photos/checklists for assignment, transfer and return.

27. **[Ask the client Q21 about unknown scanned codes](27-client-q21-unknown-code-decision.md)** — decision-complete locally, 6 November 2026.
   **Blocked by:** None. **Delivers:** Actual client/team-confirmed A: Asset not found, skip/continue with selected project preserved; new registration stays on desktop. Earlier provisional preference is superseded; no software acceptance.

28. **[Implement the client-confirmed unknown-code outcome](28-confirmed-unknown-code-outcome.md)**.
   **Blocked by:** 25 (pending); 27 is decision-complete locally. **Delivers:** Implement only confirmed A for an absent Serial/ID: Asset not found, skip/continue, unchanged assignments and retained selected project; registration on desktop. B is not selected; all implementation criteria remain unchecked.

29. **[Confirm reminder sender, recipients and update authority](29-reminder-setup-and-authority.md)** — OPEN / needs-info; seven policies plus one actual setup-status fact recorded, 6 November 2026.
   **Blocked by:** No prerequisite ticket; remaining actual reminder/setup decisions. **Delivers:** Separate Avishka-appointed maintainer authority, protected-account lifecycle and Europe/Stockholm civil 08:00 daily checks including DST. First overdue is deadline +1, then every 7 civil days at Stockholm 08:00. Missed-run/deadline-edit catch-up is one most urgent currently relevant reminder per outstanding deadline, with no backlog burst or obsolete old-deadline notices. Confirmed failures retry automatically; uncertain attempts are held for Avishka/explicit Reminder Maintainer review, with no automatic resend of that attempt. Sender/integration availability is “Neither is set up yet”; actual sender/provider setup, private recipients and actual chosen-provider delivery qualification remain open. Completion date and new insurance expiry/manually entered official inspection deadline are required together, with full prior history and reasoned audited corrections; that workflow question is resolved. Local capture-inbox tests are not actual Outlook acceptance; Ticket 30 is not released.

30. **[Maintain vehicle insurance and official inspection deadlines](30-vehicle-insurance-and-inspection-records.md)**.
   **Blocked by:** None for local record implementation: 14 is checked and 29's record authority/protection/history policy subset is confirmed. **Readiness:** checked and integrated locally with ordered13 and bounded checked-phone composition. Remaining29 setup gates outbound delivery;25 physical/hosting gates remain. **Delivers:** Open a vehicle to view its insurance details and let authorized staff maintain policies and official next inspection dates.

31. **[Send hosted advance insurance and inspection reminders](31-hosted-advance-reminder-emails.md)**.
   **Blocked by:** none for bounded LOCAL worker software after checked30; final hosted/provider acceptance remains blocked by29's actual sender/integration, private recipients and delivery setup. **Delivers:** Deliver due insurance emails to Finance and inspection emails to Avishka even when all desktop apps and staff computers are off.

32. **[Repeat weekly overdue reminders until completion](32-overdue-reminders-and-completion.md)**.
   **Blocked by:** 31. **Delivers:** Keep outstanding insurance/inspection deadlines visible through weekly emails and stop the old deadline after authorized completion.

33. **[Verify the complete desktop, phone and reminder release](33-cross-surface-release-acceptance.md)**.
   **Blocked by:** 09, 18, 19, 22, 24, 26, 28, 32. **Delivers:** Demonstrate the agreed vehicle/asset scenarios across desktop, phones, printed labels and hosted reminders before release sign-off.

## Dependency rules and frontier

- Work is not a single linear queue. Any implementation ticket can begin when its blockers are complete; the open client/setup tickets can be resolved in parallel.
- Initial frontier: implementation ticket 01; decision tickets 11, 16, 20, 23, 27 and 29.
- Tickets 04–09 use expand–migrate–contract: first one trusted service journey, then bounded workflow migrations, then removal of privileged client configuration. Public-only packaging waits for all four migration batches.
- The source migration-ledger prefactor is ticket 02. Existing search/authentication fixes can proceed without waiting for client cost or scanning decisions.
- Q21 is isolated in decision-complete Ticket 27 with actual client/team-confirmed A. Ticket 28 still waits for Ticket 25 and blocks final release through its own software acceptance. Known-asset, vehicle and reminder work must not wait for Ticket 27.
- Final release acceptance is ticket 33. Its edges name the feature endpoints; their transitive blockers cover earlier infrastructure and data migrations.

## Required testing

The latest delivery preference is one mobile-friendly scanning website, rather than separate native iOS/Android packages. Test iPhone Safari and Android Chrome over HTTPS with camera permission and decoder fallback cases. Optional PWA installation does not add offline work or move reminder scheduling into the browser.

Implementation uses end-to-end journeys as its main acceptance evidence, with red → green TDD per slice and mutation checks for changed critical rules. Test only at the agreed public UI/IPC/service/worker boundaries; use a disposable environment, real application logic and externally controlled clock/mail/storage failures. Numeric mutation thresholds and broad framework choices are not silently prescribed here. Decision tickets close on recorded answers, not invented test results.

## Scope and decision coverage

All 54 numbered user stories, all 30 confirmed interview decisions (including Q21 A, confirmed on 6 November 2026) and the six open code-review findings are mapped into the ticket bodies. The approved file cleanup is already complete and is not reopened as a new implementation ticket.

Decision tickets preserve the confirmed scope: vehicles go to projects; bills belong to vehicles and include VAT; inspection deadlines are entered manually; quantity-only equipment stays manual; valuable usage is days only. They collect remaining setup details without restarting the completed interview or assuming missing answers.

## Review before publication

Please check the granularity, the blocking edges and whether any tickets should be merged or split. Approving this breakdown can also confirm GitHub and the proposed label vocabulary. After approval, publish in dependency order, record actual issue URLs here and verify native edges (or their fallback references). Draft files do not claim to be live tickets.

## Local progress

**23/33** tickets are checked and integrated locally: nineteen software tickets (01–10, 12–15, 17–19, 21 and 30) plus decisions 11, 16, 20 and 27. Ticket 30 is checked and integrated from `8eeb9a85457f4936ccffe1493109bcf44f0e7623`; combined 315 inputs preserve checked28 and ordered migrations1–13. Its 46 accepted cases and 46 critical rules retain explicit fresh/reused provenance; seven additional root combination cases, both types and all three builds passed. See [checked integration](../../implementation/ticket-30-integration.md). Ticket22 final14 and bounded31 local worker development are released; 29 remains OPEN, and real mail, physical phones, hardware and hosting are not accepted.

The following records describe earlier checkpoints; current frontier/status above supersedes their historical release/count statements.

**22/33** tickets are now checked and integrated locally: eighteen software tickets (01–10, 12–15, 17–19 and 21) plus decision Tickets 11, 16, 20 and 27. Ticket 21 is checked and integrated from `065ea1b797084d4ebf1dc9d26b7251a476ce9ab4`, with all 269 qualified technical inputs unchanged and a separate exact-tree integration shipping preflight. Its 29 fresh ordered-composition cases, 43 byte-pinned historical domain cases and 50 fresh intended critical mutation kills remain distinct. Six required review findings were fixed and verified by the owner; concrete coordinator account-outcome findings have separate real-provider evidence. See [valuable-kit evidence](../../implementation/ticket-21-evidence.md). Ordered migrations 1–12 are checked. This supplies the checked safety boundary for Ticket 25 composition, Ticket 30’s separate capability composition and Ticket 22 implementation; those tickets remain incomplete. Tickets 23/29 stay OPEN, and physical-phone/hardware and actual email-delivery gates are unchanged.

At the earlier checked Ticket 19 checkpoint, **21/33** tickets were integrated locally: seventeen software tickets (01–10, 12–15 and 17–19) plus decision Tickets 11, 16, 20 and 27. Ticket 19 is checked and integrated from `8336bec78b5da50c4a2b72beeb5040eef346265a` with all 240 qualified technical inputs unchanged and a separate exact-tree shipping preflight. See [bill-context evidence](../../implementation/ticket-19-final-evidence.md). Its 42-case combined baseline and six post-review native passes cover 44 distinct application cases; 34 distinct critical rules retain 30 unchanged backend target/test pairs plus four final native/review mutation executions. Both review P2s were fixed and verified by the owner. Ordered migrations 1–11 are now checked; Ticket 21 can complete its valuable-kit composition against this tip, while Ticket 30 awaits checked 12 before its 13. Neither pending implementation is counted complete. Tickets 23/29 remain OPEN for genuine hardware and email-setup inputs, with no production, installer, phone or real email delivery acceptance claimed.

At the earlier checked Ticket 18 checkpoint, **20/33** tickets were integrated locally: sixteen software tickets (01–10, 12–15, 17 and 18) plus decision Tickets 11, 16, 20 and 27. Ticket 18 is checked and integrated from `12c9d6c1ed56297b1addcc03ca759b4655237536`, including its real lost-response/late-write recovery fix, with all 228 qualified technical inputs unchanged and a separate integration shipping preflight. See [original-bill evidence](../../implementation/ticket-18-evidence.md) and [recovery evidence](../../implementation/ticket-18-recovery-evidence.md). Current affected qualification is 20 fresh passes and five intended recovery kills; the earlier 35-case/22-kill/narrow scope-equivalent record remains distinct, with 16 maintenance/upgrade cases reused only through unchanged inputs and property slices. At that checkpoint Ticket 19 awaited checked migration 10 before its reserved 11; its subsequent acceptance is recorded above. Ticket 21 remains independently active, and Ticket 30 is released for local records under the gate refinement. Tickets 23/29 remain OPEN for their genuine external inputs. No production rollout, phone/hardware or actual email delivery acceptance is claimed.

The six Ticket 29 policies in `30d32ea8da8a5209c0a2bae8319f3b435764b1c3` are now checked-integrated at `18259512a18e25647deabbd3a62b3d70433c66a5`, with identical tree `db1a3b8fc57e9def18bf4c0a04c34156641d78f4` and unchanged 216 technical inputs. The existing clean branch aligned only to this checked tip before recording the actual Outlook/Microsoft 365 sender mailbox/approved automated-email integration availability response **“Neither is set up yet”**. This setup-status fact adds no policy closure: actual sender/provider setup and approved integration, private recipient provisioning and actual chosen-provider delivery qualification remain unresolved. The completion/history workflow is now settled in the next record. No provider mechanism, credentials or addresses are chosen. No purchases, mailbox creation, integration activation, external deployment or customer mail are authorized. Coordinator-permitted isolated local capture-inbox tests for future software work are an implementation/testing choice, not another client policy answer or actual Outlook/M365 acceptance; none run in this docs checkpoint. The immutable availability checkpoint `897d18b9e2e082a3ce2ef7a9cd4dcebd85cb3c7d` and all earlier commits/directories/artifacts are retained unchanged; Ticket 29 stays OPEN, Ticket 30 is not released, and the checked count remains 19/33.

Ticket 29 remains **OPEN / needs-info** after seven actual human policy answers on 6 November 2026: **“Avishka and staff she explicitly appoints (recommended)”**, **“Yes, apply the same protection (recommended)”**, **“Europe/Stockholm at 08:00 daily”**, **“First day after the deadline, then every 7 days (recommended)”**, **“Send one most urgent currently relevant reminder; no backlog burst (recommended)”**, **“Retry confirmed failures; hold uncertain outcomes for Avishka/appointed-staff review (recommended)”**, and **“Yes—require both dates, full history and correction reasons (recommended)”**. Only Avishka appoints/removes separate Reminder Maintainers for renewals, inspection deadlines, schedules and recipients; kit reviewer/account-management access grants none automatically. Protected-account reset/disable/delete is limited to Avishka or the verified target owner, preserving other-account management. Daily checks use Stockholm civil 08:00 including DST, independently confirmed. Nominal overdue slots are deadline +1 civil day, then every 7 civil days (deadline +1, +8, +15), all at Stockholm 08:00 until authorized completion plus the next deadline. After missed runs or deadline edits, re-evaluate current effective state and send one most urgent currently relevant catch-up per outstanding deadline with no backlog burst or obsolete old-deadline notices. Nominal slots remain independent; no last-send-based rephasing or exact-once provider guarantee is inferred. Automatically retry confirmed failures. Hold an uncertain provider attempt for review by Avishka or staff she explicitly appointed as Reminder Maintainers; do not automatically resend that uncertain attempt. Kit reviewer status alone grants no reminder-outcome review authority. This is not an exactly-once provider guarantee, and no retry count, backoff default or last-send-based rephasing is confirmed by this answer. For an insurance renewal or completed inspection, authorized Reminder Maintainers must record the completion date together with the new insurance expiry or manually entered official inspection deadline. Neither date alone completes this workflow. Retain the full prior completion/deadline history; corrections require a reason and preserved audit history under the existing verified actor and Entry Time conventions. This answer settles the completion/history workflow policy; no ambiguity from this question remains. Remaining: actual sender/provider setup and approved integration, private recipient provisioning and actual chosen-provider delivery qualification remain open. Ticket 30 is not released under the current graph; any explicit safe software/deployment-gate split remains coordinator-owned. Hosted reminders, Finance/Avishka routing, editable 60/30/7 defaults, weekly overdue until authorized completion plus next deadline and manually entered official dates are settled constraints. Private sign-in identity is already confirmed through Ticket 20 and does not confirm reminder addresses. This cumulative partial documentation checkpoint preserves immutable three-policy commit `58330099e3ec26f642411256e87de5f3a435a579`, four-policy commit `c077cf9daf8afd820ae027c6debb508d0f472199`, five-policy commit `981c930de8cec8e285f6af6dae58c8a14cb0829b` and all three evidence directories. Checked root integration remains coordinator-owned. It has no software/account/configuration/mail effects or Ticket 30 release. **19/33 checked and integrated** at supplied base `9c968313ed973966f522bb2749c30e966bb2186f` remains unchanged: fifteen implementation tickets plus decisions 11/16/20/27. Ticket 23 hardware unknowns and Ticket 21's separate active implementation/unchecked acceptance remain unchanged. The coordinator owns checked root integration and may advance root independently.

Ticket 27 is **decision-complete locally on 6 November 2026** after actual client/team confirmation: **A confirmed: show “Asset not found”, skip and continue; register on desktop**. Shehan’s earlier A preference was provisional, not client approval, and is now superseded. This adds one decision completion: **19/33 checked and integrated** after coordinator-owned integration with identical216 technical inputs and a separate exact-tree shipping preflight. The coordinator may advance root independently. Ticket 28 covers only A and remains **blocked by pending Ticket 25**, with all software criteria unchecked; B mobile registration is not selected. Ticket 23 hardware/device/label unknowns remain open. This decision does not delay known-asset, vehicle or reminder work and claims no software acceptance.

Ticket 23 remains **open/needs-info** after its partial answer record of 6 November 2026: scanner **“no yet decieded”**, printer/label dimensions **“undecied”**, and phones/browsers **“normal google browser it shoud work for avg phone normaly use”**. The intended ordinary-phone Chrome target is untested; preserve one responsive HTTPS website, Android Chrome and iPhone Safari acceptance, plus Chrome on iPhone where available and decoder fallback. Scanner details/additional formats/terminators, printer/label dimensions/layout, representative models/versions/minimum tested versions and physical access/testing remain outstanding. No actual camera, scanner or print acceptance is claimed, and the local empty device inventory says nothing about client hardware. Tickets 24/25 retain their blockers and unchecked criteria; Q21 is now separate decision-complete Ticket 27 with actual client/team-confirmed A; its earlier provisional preference is superseded. The partial Ticket 23 checkpoint added no completed ticket: **18/33** was the checked root count at the supplied base; Ticket 20 stays decision-complete and Ticket 21 ready/active with software acceptance pending in its separate lane.

Tickets 01–10, 12–15 and 17 are complete locally: fifteen implementation tickets plus decision-complete Tickets 11, 16, 20 and 27 give nineteen of 33 tickets checked and integrated locally. Ticket13 is checked and integrated into `feat/new-requirements`. See [disposable journeys](../../implementation/ticket-01-evidence.md), [PostgreSQL upgrades](../../implementation/ticket-02-evidence.md), [desktop authorization](../../implementation/ticket-03-evidence.md), [trusted service](../../implementation/ticket-04-evidence.md), [inventory service](../../implementation/ticket-05-evidence.md), [photos](../../implementation/ticket-06-evidence.md), [workbooks/handovers](../../implementation/ticket-07-evidence.md), [account service](../../implementation/ticket-08-evidence.md), [search](../../implementation/ticket-10-evidence.md), [equipment stays](../../implementation/ticket-12-evidence.md), [vehicle register](../../implementation/ticket-14-evidence.md) and [vehicle stays](../../implementation/ticket-15-evidence.md) for each checked scope and its limits.

Ticket 16 is decision-complete on 6 November 2026 after all six actual human answers were reconciled in its dedicated isolated lane. Coordinator-owned checked root integration of these cumulative Ticket16 docs is complete. Tickets 14 and 16 satisfied Ticket 17’s prerequisites. Ticket 17 is now complete locally in its isolated lane: 39 consolidated cases, 27 intended scoped mutant kills and both fresh review axes without material findings. See [maintenance evidence](../../implementation/ticket-17-evidence.md). Ticket17 is checked and integrated into `feat/new-requirements` with identical216 tested technical inputs and a separate exact-tree shipping preflight. At checked Ticket20 decision integration the count became 18/33; Tickets 18 and 19 have satisfied prerequisites and implementation is active in their isolated lanes, with acceptance pending. Decision completion alone is not maintenance software acceptance.

Ticket 20 is decision-complete locally on 6 November 2026: all seven human policy answers plus the coordinator’s private configuration confirmation of exactly one existing live account. No raw identity/private path/value/hash is published. Ticket 21 is ready locally with all implementation criteria unchecked; checked release/integration belongs to the coordinator. At that Ticket20 checkpoint the root count became **18/33** after coordinator-owned integration of its final decision documentation with identical216 technical inputs and a separate exact-tree shipping preflight. The earlier six-policy partial checkpoint and its artifacts remain retained. These decisions introduce no software acceptance, fresh product-test evidence or production account changes.

Ticket 11 is decision-complete; Ticket 15 supplies separate vehicle movement acceptance. Ticket 15 and checked Ticket 07 have been integrated by the coordinator into `feat/new-requirements` at `8c86bbe2b1b348070861ad5d8a0b2493028de2bc`, with unchanged checked technical inputs and separate shipping preflight. Ticket 08's checked milestone is `e9cd36c19ed212c04850303d001bffe6fbcb3091` on its own T3-bound branch. That same branch has checked the combined account/vehicle composition against only the checked integration tip; its local merge is gated by exact-tree shipping preflight. See [combined evidence](../../implementation/ticket-08-15-composition.md). Coordinator-owned checked root integration of this composition into `feat/new-requirements` is complete, with identical182 technical inputs and a separate exact-tree shipping preflight. Ticket09 has completed checked root integration with identical190 tested technical inputs and a separate shipping preflight.

Ticket 08's original 15-case baseline, 20 scoped critical kills and both review axes remain evidence, as do Ticket 15's 16 composition steps, 25 feature cases, 31 checked vehicle kills, eleven fresh wiring kills and byte-justified domain reuse. All earlier failed/refined/actionability artifacts and the legacy workbook host-timezone limitation remain explicit. Ticket 09 now qualifies a public-only Linux test-mode unpacked package locally; Windows/macOS installer and production rollout acceptance remain separate. Decision tickets 23 and 29 remain open; Tickets 20 and 27 are decision-complete locally. Ticket 20 is integrated; Ticket 27 awaits coordinator-owned checked integration.

[Ticket 09](../../implementation/ticket-09-evidence.md) is checked in its isolated lane after alignment with `f25f9607cf2eac436e1850a7da0995b7e8cc4d5b`: 28 combined cases, eight critical mutant kills and both fresh independent review axes without material findings. Migration 6 protects its named 13 app tables. Coordinator-owned checked integration into `feat/new-requirements` is complete; public distribution and Windows/macOS release qualification remain separate.

[Ticket 12](../../implementation/ticket-12-evidence.md) aligned checked root tip `8e2fd930be6b0dd7c96d1768fc201fa14f16a211` in its same isolated lane, appended private migration 7 and qualified all equipment assignment paths. Its 43-case post-review baseline, 35 affected workflow regressions and 51 fresh scoped critical mutant kills passed. Standards and Spec found five material issues; all were resolved by the owner with actual RED/GREEN and mutation evidence, without extra review agents. Green checkpoints are `a3129f8cf7c56f88e373935b087a6decb0d29c0d` and `d15004203d5196422f232c7d2f17d260cbaa6a5e`. Coordinator-owned checked root integration into `feat/new-requirements` is complete with identical202 technical inputs and a separate exact-tree shipping preflight. Ticket13 historical handover snapshots have completed checked root integration with identical207 technical inputs and a separate exact-tree shipping preflight. See [Ticket 13 evidence](../../implementation/ticket-13-evidence.md): 88 baseline cases and 17 intended scoped mutant kills, with both review findings resolved.
