# 27: Ask the client Q21 about unknown scanned codes

**Status:** Decision-complete locally — actual client/team confirmation recorded on 6 November 2026; coordinator-owned checked integration into `feat/new-requirements` complete. No software acceptance.
**Type:** Client/setup decision.
**Triage:** Decision complete; no remaining Q21 answer blocker.
**Coverage:** Interview Q21.

## Confirmed decision — 6 November 2026

The actual confirmation question was:

> What has the client/team confirmed for scanning an unknown code? Your earlier preference was provisional, so I need the actual confirmed policy.

The human's exact answer was:

> A confirmed: show “Asset not found”, skip and continue; register on desktop

This is actual client/team confirmation of **A** under the question asked. Shehan's earlier A preference was provisional and was not client approval; it is now superseded by this actual confirmation. The full safe input is retained in the coordinator's local `output/testing/coordination/ticket27-confirmed-answer.json`. Earlier provisional records remain historical evidence, not the current decision. No further Q21 question or approval is required.

- **A is selected:** an unknown scanned Serial/ID shows **Asset not found**, leaves assignments unchanged and permits skip/continue with the selected project preserved for repeated scanning of known units.
- Registration of new assets stays on **desktop**. The phone must not create/register an unknown asset, attach it to an unrelated unit, mint an automatic ID or reserve an identity.
- **B is not selected:** mobile registration would have required explicit fields, permissions and scope. No mobile create form, registration fields, registration permissions or ID-mint/reservation work is needed for this decision.
- A successful lookup finding no asset is distinct from transport, save and authentication failures. Those failures must stay visible as failures, with no false found result, assignment or successful write.

## Acceptance criteria — decision only

- [x] Record choice A and the actual client/team confirmation: show Asset not found, skip and continue, leaving new-asset registration on desktop.
- [x] Record choice B as not selected; its additional mobile registration fields, permissions and scope are not required.
- [x] Preserve that Shehan's earlier choice A was provisional and not client approval, now superseded by actual confirmation on 6 November 2026.
- [x] Reconcile the actual answer into the specification, testing scope, queue and dependent Ticket 28; close the Q21 decision on that answer.
- [x] Keep other known-asset, vehicle and reminder tickets independent of Q21; none must wait for Ticket 27.

## Dependencies and limits

No remaining decision blocker. [Ticket 28](28-confirmed-unknown-code-outcome.md) now covers only the confirmed A skip/continue flow and remains **blocked by Ticket 25**, with every implementation criterion unchecked. [Ticket 23](23-scanner-and-label-inputs.md) stays open for scanner/printer/label/device inputs and actual hardware acceptance. This answer selects no hardware, decoder formats, label layout, minimum browser version or universal Chrome/phone compatibility.

This release changes documentation only. Static shipping checks cover the exact answer and historical distinction, seven-document allowlist, links/whitespace, secret/branch guards and unchanged working/index/base/committed bytes for all 216 accepted Ticket 17 technical inputs (digest `f28a4d7e1a4a4f110ffcb50934a0a291c94a39437345d9242a3cde41cd8eec47`). Released migrations 1–9 are unchanged. No product code, build, product test, RED/GREEN, mutation, live effect or review-agent result is claimed. The checked root count is **19/33 checked and integrated** after separate exact-tree shipping preflight with identical216 technical inputs. The coordinator may advance root independently; this lane does not integrate into root.
