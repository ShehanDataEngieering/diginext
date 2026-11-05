# 06: Move photo and gallery workflows behind the service

**Status:** Complete locally — see [implementation evidence](../../implementation/ticket-06-evidence.md). No GitHub issue, push or deployment.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** Review: credential-packaging.

## What to build

Upload, view and manage inventory photos through authenticated services without distributing privileged storage access.

## Acceptance criteria

- [x] Preserve photo imports, galleries, thumbnails and photo-log workflows with private managed references.
- [x] Keep trusted desktop file-path extraction in preload/main and send permitted image content to the service; renderer and phone code receive no filesystem or service-role access.
- [x] Reject unauthorized object access and unsupported images; failed uploads remain failures to the user.
- [x] Exercise real private test storage for the happy path and controlled external failures at the storage boundary.
- [x] Keep the object-lifecycle interface extensible for immutable handover references and later PDF bills; do not claim current galleries already preserve snapshots.
- [x] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [x] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Verify real upload-to-gallery-to-view and delete/error journeys in disposable storage. Mutate object authorization and upload-failure handling.

## Blocked by

- 04 — Serve a signed-in dashboard through a trusted backend.
