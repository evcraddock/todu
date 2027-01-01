# @todu/recurring-worker

## 0.2.7

### Patch Changes

- Require the engine fix that keeps recurring tasks on their local calendar dates across daylight saving changes.
- Updated dependencies
  - @todu/engine@0.25.5
  - @todu/core@0.29.3

## 0.2.6

### Patch Changes

- Raise the minimum engine version to 0.25.4 to match the quarterly planning fix in the daemon.

## 0.2.5

### Patch Changes

- Require matching Todu dependencies for weekly plans with Life Category intentions.
- Updated dependencies
  - @todu/core@0.29.2
  - @todu/engine@0.25.3

## 0.2.4

### Patch Changes

- Require the matching Todu packages for weekly review report validation.
- Updated dependencies
  - @todu/core@0.29.1
  - @todu/engine@0.25.2

## 0.2.3

### Patch Changes

- Require the updated Todu engine so new installations include the weekly and quarterly review timeout fix.

## 0.2.2

### Patch Changes

- Updated dependencies
  - @todu/core@0.29.0
  - @todu/engine@0.25.0

## 0.2.1

### Patch Changes

- Release opt-in sync-provider API v7 with scoped canonical observations, explicit unknown-baseline initialization, guarded persisted-value receipts, bounded legacy v4 recovery readiness, consistent guarded push snapshots, and separate local operator workflow intent. Preserve v3–v6 contracts; defer approval-restricted or incompletely mapped values instead of fabricating mirrored history. Align the recurring worker's dependency metadata with the compatible host release without changing worker behavior. This release does not adopt Forgejo, migrate live data, or prove remote durability.
- Updated dependencies
  - @todu/core@0.28.0
  - @todu/engine@0.24.4

## 0.2.0

### Minor Changes

- Restore normal Changesets publication with accurate manifest version reporting. Require negotiated awaitable-stop host support before activation; cancel future intervals and drain admitted startup/interval work before stop completes. Older hosts refuse activation safely; install with the compatible daemon/core/engine release.

### Patch Changes

- Updated dependencies
  - @todu/core@0.27.0
  - @todu/engine@0.24.3
