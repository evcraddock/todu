# todu

[![CI](https://github.com/evcraddock/todu/actions/workflows/ci.yml/badge.svg)](https://github.com/evcraddock/todu/actions/workflows/ci.yml)

todu is a local-first task management project with CLI, terminal UI, and Electron clients backed by a local daemon and Automerge sync.

## Install

### Desktop app (recommended on Linux and Apple Silicon macOS)

See [Desktop settings](docs/desktop-settings.md) for model connections, sync setup, and daemon restart controls.

List pages remember filter dropdowns and sort selections locally on this computer. Each page keeps its own preferences; use **Clear filters** to clear its filters. Project and assignee dropdowns list names alphabetically.

New Task and New Project dialogs include a larger Markdown description editor with formatting controls. The dialogs resize to fit smaller windows and scroll when needed.

The desktop app is a client of your existing local daemon. Start the daemon explicitly with `todu daemon start` (or configure a user service), then open the desktop app. Desktop startup and reconnect never automatically launch, replace, or restart a daemon. If connection fails, the error explains how to check the daemon and where to find the desktop error log. See [Daemon Service Operations](docs/daemon-service-operations.md).

#### Linux install

Install the latest Linux desktop build with AppImage integration and a launcher entry:

```bash
curl -fsSL https://raw.githubusercontent.com/evcraddock/todu/main/scripts/install-linux.sh | bash
```

Install a specific version:

```bash
curl -fsSL https://raw.githubusercontent.com/evcraddock/todu/main/scripts/install-linux.sh | bash -s -- 0.18.0
```

This installs `todu.AppImage` into `~/.local/bin` and creates a desktop launcher in `~/.local/share/applications`.

#### macOS install (Apple Silicon only)

The desktop app requires **macOS 13 Ventura or later** on Apple Silicon (`arm64`). New releases no longer provide Intel Mac desktop or standalone CLI builds; historical release assets remain available unchanged.

Install the latest Apple Silicon macOS desktop build into `/Applications`:

```bash
curl -fsSL https://raw.githubusercontent.com/evcraddock/todu/main/scripts/install-mac.sh | bash
```

Install a specific version:

```bash
curl -fsSL https://raw.githubusercontent.com/evcraddock/todu/main/scripts/install-mac.sh | bash -s -- 0.18.0
```

This selects the arm64 DMG, verifies its checksum, mounts it, copies `todu.app` into `/Applications`, and unmounts the DMG. It also detects Apple Silicon from a Rosetta shell. Intel Macs are rejected before downloading or changing installed files.

Windows desktop packaging is not released yet because the local daemon transport is currently implemented for Unix domain sockets. Windows users should use the CLI companion for now.

### CLI companion (optional)

The CLI is optional for task management, but you need an explicitly started daemon for desktop usage. Use the CLI to start it or configure a daemon user service. macOS releases also bundle a CLI at `/Applications/todu.app/Contents/Resources/cli/todu`; run that executable with `daemon start` if you do not have `todu` on your PATH. The desktop app itself does not manage daemon lifetime.

Use the CLI when you want power-user workflows like:

- `todu daemon status`
- `todu daemon start|stop|restart`
- scripting or automation
- plugin or daemon-oriented local operations

Prerequisites:

- Node.js 22.12+
- npm

Install the latest CLI:

```bash
npm install -g @todu/cli
```

Install the companion CLI version listed in the desktop release's `desktop-versions.json`:

```bash
npm install -g @todu/cli@<cli-version>
```

Upgrade:

```bash
npm install -g @todu/cli@latest
```

Compatibility guidance:

- CLI, daemon, and desktop package versions are independent. Use the companion versions recorded in the desktop release; compatible daemon protocol versions, not identical package version numbers, determine connectivity.
- The desktop app version is available from the About menu and in release notes.
- The CLI and desktop app both use the same default user-local config and data paths, so the CLI targets the same local daemon and dataset unless you override paths with env vars.
- For automatic recurring task generation, follow [Recurring Worker Installation](docs/recurring-worker-installation.md).

### Herdr Desktop panel

Install with `npm install -g @todu/herdr-todu` and run `herdr-todu install-mod`. From a registered project's terminal in Herdr, run `herdr-app do pane.split --direction right --mod herdr-todu`. See the [Herdr panel guide](packages/herdr-todu/README.md#install-and-open) for prerequisites, updates, and remote spaces.

### Terminal UI app (early standalone package)

The TUI is published as its own npm app so terminal UI improvements can ship incrementally without waiting for the full desktop or CLI release surface.

Prerequisites:

- Node.js 22+
- npm

Install the latest TUI:

```bash
npm install -g @todu/tui
```

Install the TUI version matching another Todu release:

```bash
npm install -g @todu/tui@<todu-version>
```

Upgrade:

```bash
npm install -g @todu/tui@latest
```

Run the standalone TUI command:

```bash
todu-tui
```

If `@todu/cli` is also installed, running it without arguments launches the same TUI:

```bash
todu
```

The explicit wrapper remains available as `todu tui`.

From a source checkout, build the workspace first with `npm run build` or run the wrapper from the checkout where `tsx` is installed for development fallback.

Compatibility guidance:

- Preferred: keep `@todu/tui`, `@todu/cli`, and the desktop app on the same version.
- The TUI uses the same local daemon and user-local dataset as the CLI and desktop app once daemon-backed screens are enabled.
- Early TUI releases may expose only the current scaffold UI while daemon-backed views are added incrementally.

### TUI weekly planning

TUI Home's **This Week** replaces Next. It shows active tasks with a scheduled date on or before the current local Saturday, regardless of priority. Weeks run Sunday through Saturday: a task scheduled for later this week is visible all week, and using Sunday for every task in a weekly plan is supported. The scheduled date expresses weekly intent, not a required workday.

Unfinished tasks from any earlier week stay visible without rewriting their scheduled dates. Starting, completing, canceling, or moving a task to waiting removes it from This Week; so does clearing its scheduled date or rescheduling it to a future week. Unscheduled tasks and future-week tasks are excluded even at high priority. High-priority tasks remain available in Tasks.

**Now** still takes precedence for in-progress tasks and active tasks due today; **Waiting** is unchanged, and tasks are not duplicated between sections. Task priorities remain visible as guidance. Scheduled dates alone never mark tasks overdue; due dates remain deadlines. Displaying or opening Home tasks does not change their priority, due date, scheduled date, or status. Use `Shift+J/K` to switch sections, `j/k` or arrows to select tasks, and `Enter` to open one.

### TUI Project Focus

TUI Home includes **Project Focus** after Now, This Week, and Waiting. Projects appear when their status is `active` and their priority is `high`, even if they have no tasks or only routine, completed, or future-scheduled tasks. Set project priority to high when a project deserves attention now; low/medium-priority and done/canceled projects are excluded. Priority and status changes appear on the next Home refresh, including daemon data-change events and reconnects.

Use `Shift+J/K` to focus a Home section, `j/k` or arrow keys to select a project, and `Enter` to open Tasks filtered by that project, just like selecting it in Projects. Navigation keeps the selection visible. An empty focus section shows `No focused projects.` Project Focus is guidance only: displaying or opening projects does not schedule, start, or reprioritize tasks, change project fields, or alter the existing Home task selection rules. No weekly reset is needed.

### Build from source

Use Node.js 24.15 or newer on the Node 24 line for source development and tests. Run `nvm use` to select the installed version specified in `.nvmrc`. CI uses Node 24.

Additional prerequisite for standalone CLI binaries:

- Bun 1.0+

Build workspace packages:

```bash
npm install
make build
```

Build/install desktop app from a source checkout:

```bash
make dist
make install
```

- Linux install script uses the generated AppImage.
- macOS builds and installers target Apple Silicon only. Use native arm64 Node.js and Bun for macOS package builds and validation; the install script also works from a Rosetta shell on Apple Silicon.
- macOS install script mounts the generated arm64 DMG and copies the app to `/Applications`.

## Weekly planning in Electron Overview

**This Week** shows active tasks scheduled for the current Sunday–Saturday week or any earlier week, regardless of priority. Set a task's scheduled date to any day in the intended week; it becomes visible for the whole week. Unfinished tasks stay visible in later weeks without changing their scheduled dates. Unscheduled tasks and tasks scheduled for future weeks are excluded.

Tasks already shown in **In Progress** or **Coming Soon** stay in those sections without duplication. Priority remains visible as guidance, and only a passed due date marks a task overdue. To remove a task from the weekly plan, clear its scheduled date or reschedule it to a future week.

Electron Overview also includes **Project Focus** for active, high-priority projects, including projects with no tasks. Use project priority to indicate which projects deserve attention now; selecting a project opens its detail view. Changing a project's priority or status updates its membership after refresh. Project focus does not schedule or change any tasks, and the section is hidden when no projects qualify.

## Work on the project

Read first: [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md)

### Dev prerequisites

For the full local dev stack (`make dev`):

- [overmind](https://github.com/DarthSim/overmind)
- Docker (for local sync-server in `docker compose`)

### Start/stop dev stack

```bash
make dev
make dev-stop
```

This starts:
- local daemon (`packages/daemon/src/entrypoint.ts`)
- local sync-server (`docker compose up sync-server`)

### Core development commands

```bash
make run ARGS="daemon status"
make check
make test
make pre-pr
```

If you are working on Electron UI:

```bash
make dev-electron
```

For daemon path details and overrides, see [docs/cli-daemon-usage.md](docs/cli-daemon-usage.md).

## Key docs

- Contributing and required workflow: [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md)
- Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Dependency maintenance: [docs/dependency-maintenance.md](docs/dependency-maintenance.md)
- Daemon CLI behavior: [docs/cli-daemon-usage.md](docs/cli-daemon-usage.md)
- TUI startup states and diagnostics: [docs/tui-startup.md](docs/tui-startup.md)
- Electron multi-user management: [docs/electron-actor-project-auth.md](docs/electron-actor-project-auth.md)

## License

MIT
