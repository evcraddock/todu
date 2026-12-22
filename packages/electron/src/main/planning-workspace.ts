import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { type LifeCategory, parseLifeCategories } from "@todu/core";

const quarterKey = /^\d{4}-Q[1-4]$/;

export function openPlanningWorkspace(storagePath: string) {
  const file = join(storagePath, "desktop-quarter-workspace.json");
  type Workspace = {
    selection?: string | null;
    drafts?: Record<string, object | null>;
    categories?: LifeCategory[];
  };
  let workspace: Workspace = {};
  try {
    const saved = JSON.parse(readFileSync(file, "utf8"));
    if (saved && typeof saved === "object" && !Array.isArray(saved)) workspace = saved;
  } catch {
    // A new workspace has nothing to restore.
  }

  function save(next: Workspace) {
    mkdirSync(dirname(file), { recursive: true });
    const pending = `${file}.tmp`;
    writeFileSync(pending, JSON.stringify(next), { mode: 0o600 });
    renameSync(pending, file);
    workspace = next;
  }

  return {
    read(key: string): string | object | null | undefined {
      if (key === "categories") return workspace.categories;
      if (key === "selection") return workspace.selection;
      if (typeof key === "string" && quarterKey.test(key)) return workspace.drafts?.[key];
    },
    write(key: string, value: unknown) {
      if (key === "categories") {
        const categories = parseLifeCategories(value);
        if (!categories) throw new Error("Invalid life categories");
        save({ ...workspace, categories });
      } else if (key === "selection") {
        if (value === null || (typeof value === "string" && quarterKey.test(value)))
          save({ ...workspace, selection: value });
      } else if (
        typeof key === "string" &&
        quarterKey.test(key) &&
        (value === null || (typeof value === "object" && JSON.stringify(value).length <= 1_048_576))
      ) {
        save({ ...workspace, drafts: { ...workspace.drafts, [key]: value } });
      }
    },
  };
}
