# 09: Ship public-only client configuration and verify data access boundaries

**Status:** Draft — breakdown and publication not yet approved.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** Review: credential-packaging, data-api-exposure.

## What to build

Start a packaged desktop app with public configuration only and prove privileged inventory access is confined to trusted infrastructure.

## Acceptance criteria

- [ ] Stop packaging a full environment file and remove remaining runtime dependence on database/service-role credentials in distributed clients after all migration batches work.
- [ ] Inspect the actual chosen schema, API exposure and grants in the test environment; implement deliberate private-schema or RLS/grant policies rather than assuming current production exposure.
- [ ] Anonymous/public-key clients cannot bypass service authorization to read or change protected inventory or stored evidence.
- [ ] A packaged-app smoke journey signs in and exercises representative inventory, photo, workbook and Settings actions with public-only configuration.
- [ ] Inspect release resources for privileged values and document operational secret provisioning for the trusted runtime; no production rollout or paid plan change is implied.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Test extractable package resources, direct unauthorized access and the complete packaged-app journey. Mutate a required access policy or secret-packaging exclusion; report any native packaging checks unavailable on the host.

## Blocked by

- 07 — Move workbook imports and handover workflows behind the service.
- 08 — Move account-management actions behind the service.
