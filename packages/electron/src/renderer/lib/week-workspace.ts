import type { WeeklyPlanAdjustment } from "@todu/core";
import type { LifeCategory, ProjectFilter, WeekPlanInput } from "@todu/core/browser";

const prefix = "todu:week-workspace:v1:";

export type WeekWorkspace = {
  page: "review" | "prior" | "edit" | "alignment";
  paused?: true;
  step: number;
  projectIntentsStep?: true;
  projectPages?: true;
  categoryCount?: number;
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

export function weekDraft(plan: WeekPlanInput, configured: LifeCategory[]) {
  const saved = plan.lifeCategories ?? [];
  const lifeCategories = configured.map(({ id, name }) => ({
    id,
    name,
    intent: saved.find((category) => category.id === id)?.intent ?? "",
  }));
  // Keep written intentions even if a category was removed from Settings.
  for (const category of saved) {
    if (category.intent.trim() && !configured.some(({ id }) => id === category.id)) {
      lifeCategories.push(category);
    }
  }
  return { ...plan, lifeCategories };
}

export function readWeekWorkspace(week: string, configured: LifeCategory[]): WeekWorkspace | null {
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
  if (value.page === "review" || value.page === "prior") return value;
  const draft = weekDraft(value.draft, configured);
  const firstCategory = draft.focusProjects.length + 2;
  const oldMinimum =
    !value.projectPages && (value.step === 3 || (!value.projectIntentsStep && value.step === 2));
  const categoriesChanged =
    configured.length !== value.categoryCount ||
    configured.some(({ id, name }, index) => {
      const original = value.draft.lifeCategories?.[index];
      return original?.id !== id || original.name !== name;
    });
  // Older drafts reached the minimum or alignment without visiting any categories.
  // Keep the minimum text, but revisit the missing steps before offering Save.
  if (
    oldMinimum ||
    (categoriesChanged && (value.step >= firstCategory || value.page === "alignment"))
  ) {
    return { ...value, draft, page: "edit", step: firstCategory, alignment: undefined };
  }
  const last = firstCategory + configured.length;
  return { ...value, draft, step: Math.min(value.step, last) };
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
