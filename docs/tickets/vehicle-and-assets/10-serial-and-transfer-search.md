# 10: Search Item Units and transfers by Serial/ID

**Status:** Draft — breakdown and publication not yet approved.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** User stories 51, 52; Interview Q19; Review: serial-search.

## What to build

Find the intended physical unit and its movements using its visible ID, together with the existing project filter.

## Acceptance criteria

- [ ] Make the shared serial filter reach the actual repository/service lookup instead of being silently ignored.
- [ ] With at least two different serials, a serial search returns matching units rather than every unit; combine serial and project filters correctly.
- [ ] Keep transfer-history search working with the current local search-bar work, including its existing project filter and useful visible fields.
- [ ] Keep scanning identity resolution exact and distinct from human-friendly partial history search; resolve normalization/matching behaviour explicitly in the implementation without inventing new IDs.
- [ ] Show understandable empty results and preserve the search/filter state through normal interactions.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Verify UI-to-IPC/service-to-database search and transfer-history filtering. Mutate away the serial predicate and project intersection and demonstrate failures.

## Blocked by

- 03 — Enforce sign-in at every protected desktop operation.
