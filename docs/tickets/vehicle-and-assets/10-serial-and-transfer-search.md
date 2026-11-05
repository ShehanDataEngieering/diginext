# 10: Search Item Units and transfers by Serial/ID

**Status:** Complete locally — implemented, validated and reviewed on 5 November 2026; not published to GitHub.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** User stories 51, 52; Interview Q19; Review: serial-search.

## What to build

Find the intended physical unit and its movements using its visible ID, together with the existing project filter.

## Acceptance criteria

- [x] Make the shared serial filter reach the actual repository/service lookup instead of being silently ignored.
- [x] With at least two different serials, a serial search returns matching units rather than every unit; combine serial and project filters correctly.
- [x] Keep transfer-history search working with the current local search-bar work, including its existing project filter and useful visible fields.
- [x] Keep scanning identity resolution exact and distinct from human-friendly partial history search; resolve normalization/matching behaviour explicitly in the implementation without inventing new IDs.
- [x] Show understandable empty results and preserve the search/filter state through normal interactions.
- [x] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [x] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Local implementation

Branch `feat/ticket-10-serial-search`, implementation `af6f4830f61d05a126bf573a2d2ba24f614c0d6e`, integrated into `feat/new-requirements`. [Evidence](../../implementation/ticket-10-evidence.md) records six native journeys, twelve killed targeted mutants, regression checks, review and remaining boundaries.

## Testing notes

Verify UI-to-IPC/service-to-database search and transfer-history filtering. Mutate away the serial predicate and project intersection and demonstrate failures.

## Blocked by

- 03 — Enforce sign-in at every protected desktop operation.
