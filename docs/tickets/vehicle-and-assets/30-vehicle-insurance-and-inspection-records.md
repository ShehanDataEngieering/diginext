# 30: Maintain vehicle insurance and official inspection deadlines

**Status:** Draft — breakdown and publication not yet approved.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** User stories 3, 17, 20, 21, 24, 27; Interview Q11, Q14, Q17.

## What to build

Open a vehicle to view its insurance details and let authorized staff maintain policies and official next inspection dates.

## Acceptance criteria

- [ ] Record insurance company, policy number, start/expiry dates and premium, using the supplied insurance-tracker SEK context.
- [ ] Display policy status and days remaining; keep insurance amounts separate from maintenance totals.
- [ ] Use the manually entered official next inspection deadline and never infer an annual deadline solely from vehicle age.
- [ ] Enforce the confirmed Avishka/designated-staff update capabilities at the service boundary, without changing unrelated account-management policy.
- [ ] Record renewals, completed inspections and replacement deadlines through the agreed completion/history workflow.
- [ ] Preserve earlier vehicle assignments and bill history while policy/deadline records change.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Exercise authorized record/save/reload and denied ordinary-staff updates from vehicle details. Mutate designation checks, wrong deadline/status and accidental maintenance/insurance mixing.

## Blocked by

- 14 — Register vehicles and open their detail records.
- 29 — Confirm reminder sender, recipients and update authority.
