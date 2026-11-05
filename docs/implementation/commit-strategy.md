# Ticket implementation and commit strategy

The user authorised implementation in a separate T3 thread, with skills and a commit strategy, on 4 November 2026. Start at [Ticket 01](../tickets/vehicle-and-assets/01-disposable-end-to-end-environment.md), then work the unblocked frontier in the [ticket graph](../tickets/vehicle-and-assets/README.md). Earlier Draft headings do not withdraw this implementation authorisation; the six unanswered decision tickets still require actual answers.

## Ownership and branches

Keep one implementation owner per checkout, retaining the prepared changes and private development configuration. On 5 November 2026 the user explicitly requested parallel implementation threads in isolated worktrees. Ticket 07 remains in the root checkout with its separate test-file owner; Ticket 15 has its own T3-bound worktree from committed `b2d5abc0`, which excludes uncommitted Ticket 07 work. Do not run multiple implementers against the same checkout or copy uncommitted changes between lanes. Coordinate checked integration into `feat/new-requirements`.

Parallel lanes share an exclusive local `flock` for heavy builds/typechecks and live database/Auth/Storage/Electron checks. Acquire before fixture setup and hold through cleanup. Mutation coordinators lock each selected child separately and release between children; never nest locks or hold an outer lock around the static mutation parent. Static coding, reading, hashing and review can proceed concurrently. The ignored coordination record supplies the machine-local lock path and worktree bindings.

Keep `feat/new-requirements` as the integration branch. Checkpoint the completed preparation there, then use a focused `feat/ticket-<NN>-<slug>` branch for each coding ticket. Integrate a ticket back only after its checks and review pass. Do not merge into `master`, force-push, deploy, purchase services or enable customer email as part of this local implementation/commit request.

## Checkpoint the existing work first

Inspect the actual working tree and use logical, buildable groups. Suggested commit boundaries are:

1. Approved legacy-file retirement and related dependency/helper cleanup.
2. Sample-workbook repair with its round-trip and scoped mutation checks.
3. Development/production environment isolation with its routing checks and scoped mutations.
4. The existing Transfer Log search UI.
5. Requirements, glossary, review context, ticket bodies and this strategy.

Stage paths and, where necessary, individual hunks explicitly. Shared package scripts must land with the code/tests they reference. Verify each commit's actual tree is coherent; passing checks in a dirty working tree with uncommitted dependencies is insufficient. Regroup changes if that produces safer boundaries.

The pre-existing `.env.example` deletion and user-provided untracked `AGENTS.md` are outside the automatic checkpoint scope: preserve and use the instructions without sweeping those files into a commit. Preserve the client PDF and other local artifacts; generated reports and the PDF need not be committed merely because they exist. Do not restore or delete unrelated work.

## Per-ticket loop

1. Read the complete ticket, its blockers, the specification, glossary and relevant review findings. Check which prior commits already deliver part of it.
2. Use Matt Pocock's `implement` and `tdd` skills at the agreed UI/IPC/service/worker boundaries. Write one failing behaviour check, implement the smallest complete slice, then continue.
3. Prefer real end-to-end journeys and disposable persistence. Add mutation checks for changed critical rules; resolve surviving non-equivalent critical mutants and classify timeouts/equivalents honestly.
4. Run the affected checks, type check and bundle build. Use a separate build output directory while the development app is running.
5. Use the `code-review` skill with a concrete baseline and this ticket as the spec. Fix material findings before integration.
6. Use `ship-change` for explicit staging, branch protection, staged secret checks and checked Conventional Commits. Keep each commit green; do not commit a red test independently of its implementation.
7. Record the local ticket number, commit hashes, end-to-end evidence, scoped mutation result and remaining limitations. Update progress only when the acceptance criteria are actually met.

## Preflight and secret handling

Run the shipping skill's preflight before **every** commit. This project has named test scripts rather than a generic `test` script, so supply `SHIP_CHECK` with the appropriate safe checks; do not accept a no-checks-detected shortcut.

The baseline safe checks are `npm run typecheck`, a bundle build, `npm run test:parse`, `npm run test:sample` and `npm run test:env`. Run the affected sample/environment mutations and the new ticket's checks when relevant. The two existing mutation runners cover their named scopes, not the entire application.

Review staged changes with secrets redacted. Deleted legacy scripts/key files may contain sensitive old material: do not print their full deleted blobs. Never stage real environment files, private credentials, editor databases, logs or temporary fixtures. Do not bypass hooks, weaken tests, amend without a request or fabricate attribution.

## Development and unresolved decisions

Use `.env.development.local` only for development operations. It targets the separate development project; `.env.production.local` and the legacy `.env` are production configuration. Never print their values or use production for tests. Some old service-backed test scripts still load `.env` and must be guarded before running them.

Ticket 01 must establish test-target preflight before destructive setup, separate test user-data/session state, bounded Auth/Storage fixtures and a real signed-in inventory journey. The existing seven environment checks are useful prior work but do not complete that ticket.

Phone scanning is one mobile website for Android/iPhone, with HTTPS, camera permission and cross-browser decoding. Separate native apps are outside this phase. Preserve all confirmed financial, project-assignment and evidence rules in the specification.

Ticket 11 is decision-complete after its confirmed answers were recorded and reconciled on 5 November 2026. Decision tickets 16, 20, 23, 27 and 29 remain open until their answers are recorded. Q21 is provisional and must not silently become client approval. Continue independent coding tickets while waiting; raise only the next genuinely blocking question, one at a time.

GitHub ticket publication has not been performed in this workflow. Use the local numbered ticket files as the implementation queue and do not invent GitHub issue numbers. Remote pushing, PR publication and production rollout can be handled when explicitly requested; local commits and implementation are authorised now.
