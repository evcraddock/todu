import type { WeeklyPlanAdjustment } from "@todu/core";
import type { ProjectFilter, WeekPlanInput } from "@todu/core/browser";

const prefix = "todu:week-workspace:v1:";

export type WeekWorkspace = {
  page: "review" | "prior" | "edit" | "alignment";
  paused?: true;
  step: number;
  projectIntentsStep?: true;
  projectPages?: true;
  alignment?: { markdown: string; adjustments?: WeeklyPlanAdjustment[] };
  draft: WeekPlanInput;
  projectFilter: ProjectFilter;
};

function workspaceKey(key: string) {
  return key === "selection" ? "week-selection" : `week:${key}`;
}

function read(key: string): unknown {
  try {
    const disk = window.todu.planning.readWorkspace?.(workspaceKey(key));
    if (disk !== undefined) return disk;
  } catch {
    // Fall back to the renderer copy.
  }
  try {
    return JSON.parse(localStorage.getItem(prefix + key) ?? "null");
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    window.todu.planning.writeWorkspace?.(workspaceKey(key), value);
  } catch {
    // A renderer can still retain the draft during a backend upgrade.
  }
  try {
    if (value === null) localStorage.removeItem(prefix + key);
    else localStorage.setItem(prefix + key, JSON.stringify(value));
  } catch {
    // The planner still works if local storage is unavailable.
  }
}

export function readWeekWorkspace(week: string): WeekWorkspace | null {
  const value = read(week) as WeekWorkspace | null;
  if (
    !value ||
    !["review", "prior", "edit", "alignment"].includes(value.page) ||
    !Number.isInteger(value.step) ||
    value.step < 0 ||
    typeof value.draft?.minimum !== "string" ||
    !Array.isArray(value.draft.focusProjects) ||
    !Array.isArray(value.draft.taskIds)
  )
    return null;
  const last = value.draft.focusProjects.length + 2;
  const oldMinimum =
    !value.projectPages && (value.step === 3 || (!value.projectIntentsStep && value.step === 2));
  return { ...value, step: oldMinimum ? last : Math.min(value.step, last) };
}

export function writeWeekWorkspace(week: string, value: WeekWorkspace | null) {
  write(week, value);
}

export function readSelectedWeek(): string | null {
  const key = read("selection");
  return typeof key === "string" && /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null;
}

export function writeSelectedWeek(key: string) {
  write("selection", key);
}
