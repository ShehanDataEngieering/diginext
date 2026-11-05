# 09: Ship public-only client configuration and verify data access boundaries

**Status:** Complete locally — checked implementation; coordinator integration and public distribution remain separate.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** Review: credential-packaging, data-api-exposure.

## What to build

Start a packaged desktop app with public configuration only and prove privileged inventory access is confined to trusted infrastructure.

## Acceptance criteria

- [x] Stop packaging a full environment file and remove remaining runtime dependence on database/service-role credentials in distributed clients after all migration batches work.
- [x] Inspect the actual chosen schema, API exposure and grants in the test environment; implement deliberate private-schema or RLS/grant policies rather than assuming current production exposure.
- [x] Anonymous/public-key clients cannot bypass service authorization to read or change protected inventory or stored evidence.
- [x] A packaged-app smoke journey signs in and exercises representative inventory, photo, workbook and Settings actions with public-only configuration.
- [x] Inspect release resources for privileged values and document operational secret provisioning for the trusted runtime; no production rollout or paid plan change is implied.
- [x] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [x] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Test extractable package resources, direct unauthorized access and the complete packaged-app journey. Mutate a required access policy or secret-packaging exclusion; report any native packaging checks unavailable on the host.

## Blocked by

- 07 — Move workbook imports and handover workflows behind the service.
- 08 — Move account-management actions behind the service.

## Local evidence

[Ticket 09 evidence](../../implementation/ticket-09-evidence.md) records native RED/GREEN, aligned 28/28 acceptance, eight intended scoped critical kills, independent Standards/Spec zero material findings, actual Linux test-mode unpacked resources and host/production limits.
