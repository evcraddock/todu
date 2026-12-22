function storageKey(key: string) {
  return key === "selection" ? "todu:plan-quarter-selection" : `todu:quarter-workflow:v1:${key}`;
}

const workspaceCache = new Map<string, unknown>();

export function readQuarterWorkspace(key: string): unknown {
  if (workspaceCache.has(key)) return workspaceCache.get(key);
  try {
    const saved = window.todu.planning.readWorkspace?.(key);
    if (saved !== undefined) {
      workspaceCache.set(key, saved);
      return saved;
    }
    const stored = localStorage.getItem(storageKey(key));
    if (stored === null) return null;
    return key === "selection" ? stored : JSON.parse(stored);
  } catch {
    return null;
  }
}

export function writeQuarterWorkspace(key: string, value: unknown) {
  if (window.todu.planning.writeWorkspace?.(key, value)) {
    workspaceCache.set(key, value);
    return;
  }
  try {
    if (value === null) localStorage.removeItem(storageKey(key));
    else
      localStorage.setItem(
        storageKey(key),
        key === "selection" ? String(value) : JSON.stringify(value),
      );
  } catch {
    // Keep the current walkthrough usable if no storage is available.
  }
}

export function readSelectedQuarter(): string | null {
  const value = readQuarterWorkspace("selection");
  return typeof value === "string" && /^\d{4}-Q[1-4]$/.test(value) ? value : null;
}
