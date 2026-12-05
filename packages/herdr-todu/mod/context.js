// When the panel takes focus, continue following the same terminal, not the space folder.
export function panelContext(focus, allPanes, space, previous) {
  if (!focus || !space) return null;
  const tab = focus.tab;
  const candidates = allPanes.filter(p => p.tab === tab && p.terminal);
  const pane = focus.terminal ? null : candidates.find(p => p.terminal === previous?.terminal)
    ?? (!previous && candidates.length === 1 ? candidates[0] : null);
  const terminal = focus.terminal ?? pane?.terminal;
  const cwd = focus.terminal ? focus.cwd : pane?.cwd;
  if (!terminal || !cwd) return null;
  const on = terminal.includes("/") ? terminal.split("/")[0] : focus.terminal && focus.pane === null ? null : space.machine;
  return { tab, cwd, terminal, on };
}
