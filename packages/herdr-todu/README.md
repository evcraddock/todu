# Herdr Todu panel (prototype)

A task pane for Herdr Desktop. It follows the focused terminal’s repository. Use the **Status** and **Priority** filters together to narrow the list. Status defaults to open tasks; **All statuses** also includes done and canceled tasks. **Reset** restores the defaults. Select a task to see its description and discussion, including authors and timestamps. **← Tasks** returns to the list; **Refresh (r)** reloads the current view from the daemon. With the panel focused, press **r** in the task list, Task Details, or the project picker. Selecting a task does not change it. In Task Details, click **Status** or **Priority**, then click a value to save just that field. Descriptions and comments use Herdr’s native Markdown preview. Raw HTML is shown literally, and imported content pending approval stays plain text.

### Keyboard navigation

With the panel focused, use **j/k** (or ↓/↑) to move the highlight, **g/G** for first/last, and **l** or **Enter** to open. **h** goes from details to tasks or from tasks to projects. **Shift+P** toggles the project picker; choose **Follow current folder** to resume repository-based selection. Browsing another project does not change the terminal’s directory. In Task Details, **j/k** or **↓/↑** scroll by line, **Page Up/Page Down** scroll by page, and **g/G** jump to the top/bottom. On the task list, **s** opens the status filter and **p** opens the priority filter. Use **j/k** to highlight a value and **Enter** to apply it without editing any task. In Task Details, the same keys edit that task’s status or priority; **Enter** saves. **Esc** cancels either chooser. To move keyboard focus from the terminal into a neighboring panel, use Herdr’s pane navigation (⌘⌥→ for a pane on the right in the default macOS bindings).

## Try it

From the Todu repository root, with the repo’s supported Node.js version, Git, Herdr Desktop and a running Todu daemon:

```sh
npm ci
npm run build
# Test the helper from inside a registered Git checkout:
"$PWD/packages/herdr-todu/dist/index.js" tasks

# Validate the mod without installing it or changing your layout:
herdr-app check "$PWD/packages/herdr-todu/mod"
```

To opt in, expose the built helper on Herdr's PATH and install the mod under your Herdr app home. For the default local setup:

```sh
mkdir -p "$HOME/.local/bin" "${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods"
ln -s "$PWD/packages/herdr-todu/dist/index.js" "$HOME/.local/bin/herdr-todu"
cp -R packages/herdr-todu/mod "${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/herdr-todu"
```

Use an unused mod destination; the helper symlink needs this built checkout to stay in place. From the project terminal, open a split with:

```sh
herdr-app do pane.split --direction right --mod herdr-todu
```

If several terminals are present and the mod does not yet know which folder to use, focus the desired terminal once. For a remote space the helper, Git and the daemon must be available on that machine; the panel does not fall back to local data. Close the mod pane to dismiss it.

## How it works

The Herdr view invokes a short-lived TypeScript helper with the terminal’s working directory. It uses the workspace CLI’s socket client and configuration; it does not initialize storage or launch a daemon. No Pi extension or Git provider credentials are required.

Edits target the task ID. The helper checks its project before saving, but the check and write are separate daemon calls. If another client moves that task between the two calls, the edit can follow it into the destination project.

Matching follows the Pi extension’s repository check: prefer `origin`, otherwise use a sole remote. Match the normalized provider and target ref to exactly one repository integration binding (including bindings with sync disabled), then use its project ID. No match, ambiguous remotes or bindings, and unavailable data produce a message rather than a guessed project. The open list includes active, in-progress and waiting tasks, with in-progress tasks first.
