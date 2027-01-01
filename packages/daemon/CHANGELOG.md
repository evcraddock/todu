# @todu/daemon

## 0.29.5

### Patch Changes

- Require the engine fix that keeps recurring tasks on their local calendar dates across daylight saving changes.
- Updated dependencies
  - @todu/engine@0.25.5
  - @todu/core@0.29.3

## 0.29.4

### Patch Changes

- Keep Life Category membership fixed after the first successful quarterly plan save, including for legacy plans and concurrent edits.
- Updated dependencies
  - @todu/engine@0.25.4

## 0.29.3

### Patch Changes

- Save weekly Life Category intentions with the week plan and support older plans without category notes.
- Updated dependencies
  - @todu/core@0.29.2
  - @todu/engine@0.25.3

## 0.29.2

### Patch Changes

- Require the matching Todu packages for weekly review report validation.
- Updated dependencies
  - @todu/core@0.29.1
  - @todu/engine@0.25.2

## 0.29.1

### Patch Changes

- Fix weekly and quarterly review timeouts by using current task status and last edit time instead of replaying document history.
- Updated dependencies
  - @todu/engine@0.25.1

## 0.29.0

### Minor Changes

- Release weekly and quarterly planning through the standalone daemon. Wait for the local catalog before serving data requests during startup.

### Patch Changes

- Updated dependencies
  - @todu/core@0.29.0
  - @todu/engine@0.25.0

## 0.28.2

### Patch Changes

- Retire half-open native peer connections so direct sync recovers automatically without weakening duplicate replica identity protection.
- Updated dependencies
  - @todu/engine@0.24.6

## 0.28.1

### Patch Changes

- Require engine ^0.24.5 so fresh daemon installations include the replication socket ownership and shutdown cleanup fixes.
- Updated dependencies
  - @todu/engine@0.24.5

## 0.28.0

### Minor Changes

- Release opt-in sync-provider API v7 with scoped canonical observations, explicit unknown-baseline initialization, guarded persisted-value receipts, bounded legacy v4 recovery readiness, consistent guarded push snapshots, and separate local operator workflow intent. Preserve v3–v6 contracts; defer approval-restricted or incompletely mapped values instead of fabricating mirrored history. Align the recurring worker's dependency metadata with the compatible host release without changing worker behavior. This release does not adopt Forgejo, migrate live data, or prove remote durability.

### Patch Changes

- Updated dependencies
  - @todu/core@0.28.0
  - @todu/engine@0.24.4

## 0.27.0

### Minor Changes

- Advertise awaitable-stop support and drain admitted worker/provider and RPC work before engine close or successful shutdown logging. Preserve pending/failure visibility, refuse unsafe reactivation/reuse/join, and surface cleanup errors without changing provider API v3/v4/v5/v6 or the existing CLI deadline.

### Patch Changes

- Updated dependencies
  - @todu/core@0.27.0
  - @todu/engine@0.24.3

## 0.26.0

### Minor Changes

- Support opt-in API v6 pull context and fail-closed cancellation exclusions so verified cancelled unavailable targets do not block unrelated synchronization. Refresh observations per eligible pull and revalidate exclusions before application and after persistence/flush at acknowledgment invocation. Preserve legacy provider behavior, identity guards, approvals, pending-pull replay, and retry/error visibility. Forgejo adoption remains separate.

### Patch Changes

- Updated dependencies
  - @todu/core@0.26.0
  - @todu/engine@0.24.2

## 0.25.1

### Patch Changes

- 6fd10a9: Complete normal established-replica LAN setup: publish the successfully bound local endpoint after committed dataset activation and automatically reconcile received known-peer roster changes without manual endpoint publication or peer reload. Preserve native identities, manual endpoint intent, independent server roles, and opt-in restart-to-apply safety. Add an optional saved advertised-endpoint override and separate publication status/errors, plus real loopback setup/exchange coverage and supported-platform CI.
- Updated dependencies [6fd10a9]
  - @todu/core@0.25.2
  - @todu/engine@0.24.1

## 0.25.0

### Minor Changes

- 6d1dee3: Enable sync-provider API v5 task field-group reconciliation with independent winners, remote-wins equal/missing-clock conflicts, structured diagnostics, and winning-value acknowledgment after local persistence. Preserve v3/v4 behavior and defer incomplete assignment mappings.

  Guard v5 task mutations against intervening local edits at the engine boundary, including same-millisecond value changes; preserve the checked clock and retry stale reconciliation rather than restoring an older timestamp. Bootstrap detail repairs and task links use the same guarded path.

  Retain host-local interrupted content application records across failed saves and restart, because title metadata and body details persist separately. Recheck fresh values before acknowledgment, preserve newer edits, and fail ambiguous partial recovery closed. Providers continue to own mirrored snapshots and pending remote writes; no Forgejo-specific mappings, distributed locks, or live configuration changes are included.
- 2dfa2f1: Add trusted-LAN device enrollment through one known peer and explicit local approval. Pristine pending startup avoids default catalog creation and automation; same-dataset replicas retain their identities, data, server configuration, provider state, and worker execution. Bound metadata requests and durable approval receipts support expiry, denial, retries, restart, and abandonment without automatic membership/data cleanup.

  Attach native Automerge replication only after managed approval and eligibility validation, retaining the explicit approved-source link without editing configured-server settings. Serialize native first-use replica identity initialization so persisted, roster, and announced storage IDs agree. This is not authentication, a registry authorization layer, or a guarantee of complete offline replication.
- a0008a4: Add a disabled-by-default LAN sync listener using the existing native Automerge Repo and WebSocket adapter. Require an explicit bind address, accept only the current catalog's sync route, keep administration private, and leave local daemon operations available after binding errors. Add local CLI configuration and listener status without changing server settings or worker assignments. Enrollment and automatic roster-derived connections remain follow-up work.
- 7411098: Add private `todu sync server status|set|enable|disable` controls for machine-local optional server settings. Retain disabled destinations for re-enablement and apply explicit changes without replacing the Repo or restarting the daemon. Preserve legacy URL-default enablement, genuine environment precedence, YAML comments/unrelated settings, identities/data, listener configuration, and provider/worker state. Keep `sync start|stop|restart` runtime-only.

  Preserve independent direct peers and approved sources across server disable, repointing, or connection loss, including cached roles borrowing the configured-server transport. Retain a shared native adapter in place with independent role lifetimes, sharing it again on re-enable rather than opening competing sockets. Reconcile and publish pending enrollment engines atomically against local settings updates. Use existing native identity/retry/disposal handling without a new roster watcher, replication protocol, or sharing/authorization filter. Observe retained native channel replacement/recovery and reconcile disconnected or missing adapters so repeated loss does not leave stale connected state. Status reports intent/connection state, not convergence or durability. Real-device exchange and failure recovery still require separately authorized manual verification.
- fc80b1f: Use the shared dataset roster for native peer connections when the daemon's dataset becomes active or `todu sync peers reload` explicitly refreshes targets. Reuse existing identity-checked transport, retry/disposal handling, and matching source/server links without a background roster watcher or new replication/retry layer.

  Enrollment reuses the published endpoint or concrete local listener configuration, with an optional `--advertise` override. New requests include an advertised endpoint while historical journals remain readable; listener enablement and binding stay explicit. Preserve local data, configured servers, provider state, and worker assignments. Reload reports target reconciliation, not successful synchronization. Real-device synchronization and recovery require manual production verification beyond local wiring tests.

### Patch Changes

- 6bdb4ab: Expose reliable note `updatedAt` timestamps for content and authorship edits, with validated imported clocks and stable creation-time fallback for legacy notes. Preserve edit clocks through persistence and migrations without scanning note buckets at startup.

  Export actual note edit timestamps to sync providers and preserve newer external comment clocks on import. Compare incoming edits against local edit time so repeated or older deliveries do not overwrite newer local edits; tag, approval, and provenance bookkeeping do not manufacture content edits.
- e3f6b6e: Preserve another daemon's Unix socket during failed competing startup and shutdown. Serialize socket publication/cleanup, bind privately, and only unlink the public endpoint owned by the current transport.
- Updated dependencies [6d1dee3]
- Updated dependencies [2d3c8f1]
- Updated dependencies [2dfa2f1]
- Updated dependencies [6bdb4ab]
- Updated dependencies [a0008a4]
- Updated dependencies [7411098]
- Updated dependencies [fc80b1f]
  - @todu/core@0.25.0
  - @todu/engine@0.24.0

## 0.24.1

### Patch Changes

- bc42cc7: Fix graceful shutdown hanging on idle or persistent connected clients. Stop RPC admission, drain actual in-flight handlers even after response timeout or client disconnect, clean up connections and subscriptions, and close the final engine after any admitted catalog join. Keep Node alive until shutdown actually settles, including disconnected handlers with only unreferenced timers. Propagate shutdown failures instead of reporting successful process shutdown or reusing an unsafe runtime instance.

## 0.24.0

### Minor Changes

- ad05646: Add sync-provider API v4 with opaque pull checkpoints acknowledged only after successful local application and storage flush. Keep API v3 providers supported, fail closed on application errors, repair partially persisted task details on equal-timestamp replay, and recover replayed imported comments without duplicates when provenance persistence fails. Drain tracked local filesystem writes on shutdown and show interactive activity dots during daemon stop/restart without changing JSON output.

### Patch Changes

- a1b9435: Pin the stable Automerge core runtime to 3.5.0 and use the updated engine WebSocket dependency and nonnegative Repo storage throttle delay repair. Retain stable Repo 2.5.6 and its existing installation patches; the maintainer-approved UUID 9.0.1 exception for GHSA-w5hq-g745-h8pq remains.
- Updated dependencies [ad05646, a1b9435]
  - @todu/core@0.24.0
  - @todu/engine@0.23.7

## 0.23.3

### Patch Changes

- ca373f1: Support npm package specifiers in daemon plugin configuration and keep fresh daemon installations on the engine-compatible Automerge runtime.
