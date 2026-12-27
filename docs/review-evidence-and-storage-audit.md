# Review evidence and storage boundaries

## What a review can report

Weekly and quarterly reviews use Todu's public task, project, note, and habit methods. The collector in `packages/engine/src/quarter-review-evidence.ts` lists current tasks once and fetches descriptions only for matching completions. It does not replay document history. A saved plan is optional context, not a prerequisite for a first weekly review.

- For a currently `done` or `canceled` task, `completedAt` or `canceledAt` in the evidence is an **estimate** based on `updatedAt`. The period includes the first local midnight and excludes the next period's first midnight. A later edit can move a task to a different period. An explicit backdated `updatedAt` changes the estimate. Reopened tasks no longer count as completed.
- Weekly scheduled work uses the current `scheduledDate` and `currentStatus`. Rescheduling a task can change what appears in a newly generated review. These fields do not describe the task at week end. A saved weekly plan remains a separate record of intent.
- Notes still use their creation dates. Pending imported notes and descriptions are omitted. Saved reviews are not regenerated when tasks change.

## Desktop weekly retrospective

The weekly review uses the plan for comparison, not as a project filter. The desktop supplements the period response with public task and project metadata, groups dated comments by task, and requests missing approved descriptions for commented tasks and in-progress reading. It passes only relevant records to the assistant. Task IDs are deduplicated within each project; scheduling or carrying a book in progress does not by itself imply progress. The completed **Weekly health review** task scheduled for the following Sunday (or the closing Saturday) can contribute approved comments outside the normal date range. No other following-week comments are requested. Habit streaks at generation time are labeled separately from check-ins during the reviewed week.

Project Activity describes changes and links to projects and their evidence tasks. Life Categories interprets those changes for each configured area, separately from any quarterly goal rating. Focus Alignment requires a weekly plan; the other sections, including Looking Ahead, work without one.

Opening a report reads the saved version, including older reports without the new sections. **Regenerate review** asks for confirmation and uses the current records and configured categories. The app validates the complete response before requesting a replacement. A failed generation leaves the saved review available.

## Storage audit for task-bda83438

This is a source comparison, not a storage migration or a live recovery test. None of the following changes are needed for reviews.

### Enrollment

`packages/engine/src/enrollment-storage.ts` checks for a catalog marker and, when it is absent, looks for `snapshot` or `incremental` directories. The pinned Repo API has no read-only **is this installation pristine?** operation. `StorageAdapterInterface.loadRange` loads values by key prefix, not a metadata-only inventory of datasets. A missing marker alone cannot rule out an existing replica.

A layout-independent option is to accept only a new or empty directory, or a strictly defined set of known non-dataset files, and refuse unrecognized entries and symlinks. That would reject some installations accepted today. Agree on allowed files and recovery instructions before changing this safeguard. Do not bootstrap a repository just to check for data.

### Offline compaction

`packages/engine/scripts/compact-task-lists.mjs` copies the entire stopped installation before using Repo to replace task lists. Repo 2.5.6 exposes `export(id)` for a known document, not a consistent backup of the installation. A set of document exports does not preserve the catalog marker, local identity and sync metadata, other application files, or unreferenced documents. Keep the offline copy. A replacement would need an inventory and a verified full restore preserving identity and sync state, not just a successful document import.

### Install-time patches

Compared `packages/engine/scripts/patch-automerge-repo.mjs` with the published, unpatched [Repo 2.5.6](https://www.npmjs.com/package/@automerge/automerge-repo/v/2.5.6) and [WebSocket 2.5.6](https://www.npmjs.com/package/@automerge/automerge-repo-network-websocket/v/2.5.6) sources, and the corresponding `2.6.0-alpha.5` sources. The alpha is a comparison point, not a proposed dependency. [Repo 3.0.0](https://www.npmjs.com/package/@automerge/automerge-repo/v/3.0.0) changes the storage and network backend model; it is not a drop-in upgrade.

| Patch | Finding and recommendation |
| --- | --- |
| 1. Sync response | `DocSynchronizer` in 2.5.6 sends the pre-receive document. Keep the fix. The alpha defers the response until after installing the new document; recheck peer convergence on upgrade. |
| 2. Removed adapter connection | `NetworkSubsystem` can connect an already removed adapter after peer metadata resolves, including in the alpha. Keep the membership guard. Todu's disposed-client guard does not cover all adapter types. |
| 3. Adapter listener cleanup | Neither version clears listeners in `removeNetworkAdapter`. Todu's remote client and LAN listener also clear them in their teardown paths. Candidate for removal after verifying every removal and error path, including connection races. |
| 4. Storage throttle | The 2.5.6 `asyncThrottle` can pass a negative timer delay. Keep the clamp. The alpha has the equivalent `Math.max(0, …)`; recheck `storage-throttle.test.ts` on upgrade. |
| 5. Timer and disconnect fields | The pinned WebSocket client tracks only the interval. Keep the fields required by patches 6–10. The alpha tracks the two timeouts and disconnect state. |
| 6. Connect reset | Required with the local disconnect guard to allow intentional reuse. The alpha also resets the flag in `connect`. |
| 7. Disabled retries | Both versions start an interval even for zero delay. Keep the positive-interval guard for callers disabling retries. |
| 8. Readiness timeout | The pinned client cannot cancel its one-second readiness callback. Keep tracking it. The alpha clears the previous readiness timer and cancels it on disconnect. |
| 9. Reconnect timeout | The pinned client can reconnect after disposal. Todu's remote watchdog replaces `onClose`, but the local client does not. Keep the guard and cleanup. The alpha tracks and guards the reconnect timeout. |
| 10. Deterministic disconnect | Keep the pinned fix for early and repeated teardown. The alpha cancels timers and guards repeated calls, but still asserts a socket exists on first disconnect and does not clear the remote peer ID. |

No patch was removed. Source equivalence alone is not proof of safe removal. Before retiring any patch, exercise the unpatched candidate against the affected sync, adapter teardown, and throttle tests, including disconnect before readiness and delayed reconnect after disposal.
