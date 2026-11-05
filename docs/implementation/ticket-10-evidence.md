# Ticket 10 implementation evidence

Branch: `feat/ticket-10-serial-search`. Baseline: `32085cabb9fbaaaf15d02624583a80b6040be049`. Checked implementation tree: `c378c30469d4a32bd8d7605243c7a8cf1224f138`. Implementation: `af6f4830f61d05a126bf573a2d2ba24f614c0d6e`, integrated locally into `feat/new-requirements` with a checked merge commit.

## Search behaviour

The Item Units search box now sends the shared `ItemUnitFilter.serialSearch` to the actual repository through preload/IPC. It trims input edges and finds case-insensitive literal substrings. `%` and `_` are ordinary ID characters. Project, item, status and serial predicates intersect.

`ItemUnitFilter.serialId` provides exact identity lookup: trim input edges, preserve case, punctuation and internal characters, and return no matches for blank input. `DG-1`, `DG-10`, `dg-1` and `DG1` remain different identities. Existing IDs are not rewritten or replaced. Quantity-only units are not resolved from an empty code. Human search and exact lookup are separate fields on the same existing IPC contract; shared imports keep preload/main declarations synchronized without adding a channel.

The existing Transfer Log retains partial search across serials, item/category, date/status, source/destination project labels, actors and notes, intersected with its project filter. Search/project selections remain during detail expansion, collapse and filter changes. Item Unit search/project state survives opening, cancelling and saving an edit.

Pending unit reloads display an updating status and accessible busy state. Only the latest reload can replace results or errors; dependency changes and page cleanup invalidate older requests. Async edit/delete/transfer completions read the current filter when reloading, rather than an earlier event handler's filter. No empty-result message is shown while reloads are pending.

## Red and green observations

- A native search for one serial still displayed a different unit before the change. Wiring the shared human-search field to the repository predicate made it pass.
- Exact IPC lookup returned prefix/case/punctuation variants and a quantity-only unit before its predicate was added. The real exact lookup now passes, including padding, blank and absent-code cases.
- A real pending search had no visible progress feedback. The updating/busy state passes the native delayed-response check.
- Holding the first real Auth response let an older search replace newer results. A request sequence guard made the same native case pass. The test waits through the public busy state, without an arbitrary delay.
- Review highlighted an inherited late-delete closure risk. A native case reproduced the current search disappearing after an earlier confirmed delete completed. Reload now reads the current filter reference; the same case passed individually and in the full staged suite.
- Existing Transfer Log search passed the native journey with four real recorded moves. The first test attempt used the wrong sidebar label; correcting the locator to the actual “Transfers” button fixed the test, without a product change.

## Validation and mutation scope

Use the [guarded disposable setup](disposable-testing.md):

```bash
DIGINEXT_TEST_CONFIG=.env.test.local xvfb-run -a npm run test:desktop:search
DIGINEXT_TEST_CONFIG=.env.test.local xvfb-run -a npm run test:mutation:search
```

Six native cases passed together against the checked staged tree, exercising UI-to-IPC-to-PostgreSQL search, exact IPC lookup, literal wildcard characters, serial/project intersection, empty results, edit persistence/filter retention, pending feedback, controlled response ordering, pending-delete completion, and Transfer Log fields/project history/detail state. Fixtures and application operations remain real; only delivery timing of actual external Auth responses is controlled.

The mutation runner killed all twelve selected regressions: remove the human predicate, omit renderer forwarding, remove exact lookup, fold exact case, accept exact prefixes, return every unit for blank identity, interpret ID characters as wildcards, union project/serial predicates, accept an older response, reload an old filter after action completion, ignore transfer search, and ignore the transfer project filter. Each reached its intended behavioural assertion. There were zero survivors, timeouts, invalid, uncovered or equivalent outcomes. The generated report's 118 input hashes match the checked staged tree; reports remain uncommitted. This is a hand-seeded search scope, not a whole-app mutation score.

The staged-tree shipping run also passed type checking, the bundle build, parser (13), sample (2), environment routing (8), disposable guards (10), inventory flows (73), import guards (21), surfaces (15), users (15), upgrades (4), fixture recovery (1), connection reuse (1), native inventory (1), native upgrade/restart (1), and desktop authorization (12). The authorization suite rechecks the shared external-response timing helper's unchanged default behaviour. Unchanged earlier mutation scopes retain their recorded Ticket 01–03 evidence. No fixture manifests remained after the run.

## Review and limits

Independent standards/spec agents reviewed `8c528a58b4395173dd87d3988e2519744a1f1797` against `32085ca`. Neither found a documented-standard breach, actionable smell or product/spec mismatch. Standards additionally identified the inherited pending-delete/filter risk; the parent reproduced it, added the small current-filter correction above, and checked its native regression and targeted mutant. Spec correctly kept completion gated on final tests, mutations and shipping checks. The staged-tree and final evidence-only shipping checks passed before the implementation commit; its 118 tested inputs match the report. Ticket 10 is complete locally.

Search/filter persistence here covers the tested page interactions; no durable cross-session search preference is introduced. Exact lookup supplies data semantics for later scanner workflows, without implementing hardware/QR delivery or the unknown-code outcome. Decision tickets 23 and 27 remain open. No new IDs, schema migration, production action, deployment, push or PR publication is included. The existing serial/project indexes support exact lookup and project filtering; no large-inventory substring-search performance claim is made.

Reference: [PostgreSQL substring and case functions](https://www.postgresql.org/docs/current/functions-string.html).
