# Herdr Todu panel

A task pane for Herdr Desktop. It follows the focused terminal’s folder. Use the **Status** and **Priority** filters together to narrow the list. Status defaults to open tasks; **All statuses** also includes done and canceled tasks. **Reset** restores the defaults. Select a task to see its description and discussion, including authors and timestamps. **← Tasks** returns to the list; **Refresh (r)** reloads the current view from the daemon. With the panel focused, press **r** in the task list, Task Details, or the project picker. Selecting a task does not change it. In Task Details, click **Status** or **Priority**, then click a value to save just that field. Descriptions and comments use Herdr’s native Markdown preview. Raw HTML is shown literally, and imported content pending approval stays plain text.

### Keyboard navigation

With the panel focused, use **j/k** (or ↓/↑) to move the highlight, **g/G** for first/last, and **l** or **Enter** to open. **h** goes from details to tasks or from tasks to projects. **Shift+P** toggles the project picker; choose **Follow current folder** to resume automatic folder selection. Browsing another project does not change the terminal’s directory. In Task Details, **j/k** or **↓/↑** scroll by line, **Page Up/Page Down** scroll by page, and **g/G** jump to the top/bottom. On the task list, **s** opens the status filter and **p** opens the priority filter. Use **j/k** to highlight a value and **Enter** to apply it without editing any task. In Task Details, the same keys edit that task’s status or priority; **Enter** saves. **Esc** cancels either chooser. To move keyboard focus from the terminal into a neighboring panel, use Herdr’s pane navigation (⌘⌥→ for a pane on the right in the default macOS bindings).

## Install and open

You need Herdr Desktop, Node.js 24+ with npm and a running Todu daemon on a supported Unix host. Git is only needed for the repository-binding fallback. Installing this panel does not install a daemon service, start a daemon, or register a project.

```sh
npm install -g @todu/herdr-todu
herdr-todu install-mod
```

Run this as the user who runs Herdr. The installer writes the panel into `${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/herdr-todu` and records the installed helper and Node executable so the local GUI does not need your interactive shell's PATH. It does not modify your layout, keybindings or other mods. If migrating from the manual preview, move the old mod directory aside and retire its old helper launcher first; the installer will not overwrite an unmanaged mod. Use `command -v herdr-todu` to check which helper your shell is invoking.

From a terminal in the project folder inside Herdr, open the panel:

```sh
herdr-app do pane.split --direction right --mod herdr-todu
```

The pane title should show the project's name. If several terminals are present, focus the project's terminal once. To diagnose a connection or binding problem, run `herdr-todu tasks` in that terminal. Remote spaces run the helper on the **remote machine**: install the npm package there too and ensure Herdr's remote environment can find Node and `herdr-todu` on PATH and reach that machine's daemon. Git is needed on the remote host only for the repository-binding fallback.

## Update

```sh
npm install -g @todu/herdr-todu@latest
herdr-todu install-mod
```

Close and reopen the panel. Repeat the install commands if you change your Node version manager's active installation or move your npm global prefix. No source checkout, build, or custom launcher is needed.

## How it works

The Herdr view invokes a short-lived TypeScript helper with the terminal’s working directory. It uses the workspace CLI’s socket client and configuration; it does not initialize storage or launch a daemon. No Pi extension or Git provider credentials are required.

Edits target the task ID. The helper checks its project before saving, but the check and write are separate daemon calls. If another client moves that task between the two calls, the edit can follow it into the destination project.

An explicit project selection wins. Otherwise the panel first looks for a Todu project whose name exactly matches the current folder’s basename. For example, `drewcraddock.com/` selects the project `drewcraddock.com` even if its remote is `itscratic/drewcraddock-website`. No Git binding or sync is needed for this match. If multiple projects share the folder name, use **Projects** to choose one.

Only if no project name matches does the panel check the Git repository: prefer `origin`, otherwise use a sole remote. Match the normalized provider and target ref to exactly one repository integration binding (including bindings with sync disabled), then use its project ID. No match, ambiguous remotes or bindings, and unavailable data produce a message rather than a guessed project. The open list includes active, in-progress and waiting tasks, with in-progress tasks first.
