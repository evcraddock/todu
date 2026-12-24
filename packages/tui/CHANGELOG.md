# @todu/tui

## 0.27.1

### Patch Changes

- Negotiate daemon protocol 2 and explain how to update an incompatible running daemon.

## 0.27.0

### Minor Changes

- Add TUI Project Focus and Sunday–Saturday This Week planning with carryover, priority guidance, and viewport-safe navigation.

## 0.26.2

### Patch Changes

- Update the repository lockfile's transitive `shell-quote` dependency to 1.12.0, resolving GHSA-pqg4-j6r4-53mv within the existing React DevTools and Changesets dependency ranges. Published packages do not include this workspace lockfile; downstream installations resolve their own transitive dependencies.
- 4bd7407: Show early terminal startup feedback while the UI loads. Distinguish Home loading, ready, refresh, and failure states, and avoid showing empty task sections before the initial daemon request succeeds.
- Updated dependencies [6d1dee3]
- Updated dependencies [2d3c8f1]
- Updated dependencies [2dfa2f1]
- Updated dependencies [6bdb4ab]
- Updated dependencies [a0008a4]
- Updated dependencies [7411098]
- Updated dependencies [fc80b1f]
  - @todu/core@0.25.0

## 0.26.1

### Patch Changes

- Fix project status filtering in the terminal UI.
- Updated dependencies [ad05646]
  - @todu/core@0.24.0

## 0.26.0

### Minor Changes

- ccd7f3d: Open the selected Home task directly in the Tasks view with its project and detail selected.

## 0.25.0

### Minor Changes

- 1a62681: Add a weekly Journal screen with date-and-time-only rows, terminal-editor entry creation and editing, and Sunday-through-Saturday navigation.

## 0.24.0

### Minor Changes

- c12f2eb: Open the configured terminal editor when composing task comments.
- 6ba0065: Add an interactive habits section with today's check-in state and keyboard toggling.
- 5ee2c02: Add a Home summary for current and waiting tasks while keeping interactive habits on their own route.

## 0.23.10

### Patch Changes

- 51ef4f6: Show concise context-aware footer shortcuts and move route navigation into the TUI header.
- 7ffb47e: Improve task detail hierarchy with bounded descriptions and comments.
- 2366587: Add bordered full-height pane layouts for Tasks and Projects screens.
- d69eb2f: Show current view and task-filter summary in the TUI header.
- e31561b: Add context-aware task and project list filter modals.
- 4c56d0e: Render supported Markdown in task detail descriptions and comments.
- 090a9eb: Add viewport-aware task and project list windows with scroll indicators.

## 0.23.9

### Patch Changes

- 3fc53d8: Make the TUI frame use the full terminal viewport height and width.
- 1bafcc3: Add a permanent project pane to the TUI tasks view.

## 0.23.8

### Patch Changes

- acb5483: Wire daemon events and reconnect recovery into the TUI.

## 0.23.7

### Patch Changes

- 9a569a2: Add TUI task comment input.

## 0.23.6

### Patch Changes

- 72c092c: Add TUI task status actions.

## 0.23.5

### Patch Changes

- Add TUI project filtering.

## 0.23.4

### Patch Changes

- 8e16842: Add TUI daemon domain client and data status panel.
- 655c17f: Add TUI app shell navigation.
- aeefe44: Add TUI task list and detail read model.

## 0.23.3

### Patch Changes

- dcf5cc6: Add daemon connection lifecycle to the TUI.
