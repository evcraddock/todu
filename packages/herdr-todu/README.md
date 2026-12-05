# Herdr Todu panel (prototype)

A read-only task pane for Herdr Desktop. It follows the focused terminal’s repository. Select an open task to see its description and discussion, including authors and timestamps. **← Tasks** returns to the list; **Refresh** reloads the current view. Selecting a task does not change its status. Descriptions and comments are displayed as plain text.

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

Matching follows the Pi extension’s repository check: prefer `origin`, otherwise use a sole remote. Match the normalized provider and target ref to exactly one repository integration binding (including bindings with sync disabled), then use its project ID. No match, ambiguous remotes or bindings, and unavailable data produce a message rather than a guessed project. The open list includes active, in-progress and waiting tasks, with in-progress tasks first.
