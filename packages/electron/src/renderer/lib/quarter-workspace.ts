import type { QuarterPlanInput } from "@todu/core";
import {
  DEFAULT_LIFE_CATEGORIES,
  type LifeCategory,
  parseLifeCategories,
} from "@todu/core/browser";

function storageKey(key: string) {
  return key === "selection" ? "todu:plan-quarter-selection" : `todu:quarter-workflow:v1:${key}`;
}

export const LIFE_CATEGORIES_CHANGED = "todu:life-categories-changed";

const workspaceCache = new Map<string, unknown>();

export function readQuarterWorkspace(key: string): unknown {
  if (key !== "categories" && workspaceCache.has(key)) return workspaceCache.get(key);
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

export function readLifeCategories(): LifeCategory[] {
  return parseLifeCategories(readQuarterWorkspace("categories")) ?? [...DEFAULT_LIFE_CATEGORIES];
}

export function saveLifeCategories(categories: LifeCategory[]): boolean {
  try {
    if (!window.todu.planning.writeWorkspace?.("categories", categories)) return false;
    window.dispatchEvent(new Event(LIFE_CATEGORIES_CHANGED));
    return true;
  } catch {
    return false;
  }
}

export function categoriesForPlan(plan: QuarterPlanInput): LifeCategory[] {
  if (plan.lifeCategories) return plan.lifeCategories;
  const projects = new Set(plan.focusProjects.map(({ id }) => id));
  const legacy = new Map(DEFAULT_LIFE_CATEGORIES.map((category) => [category.id, category]));
  for (const { id, name } of plan.goals) {
    if (!projects.has(id)) legacy.set(id, { id, name });
  }
  return [...legacy.values()];
}

// Keep categories no longer in Settings so existing goals are never discarded.
export function orderLifeCategories(
  categories: LifeCategory[],
  preferences: LifeCategory[],
): LifeCategory[] {
  const order = new Map(preferences.map(({ id }, index) => [id, index]));
  return [...categories].sort(
    (left, right) =>
      (order.get(left.id) ?? preferences.length) - (order.get(right.id) ?? preferences.length),
  );
}
