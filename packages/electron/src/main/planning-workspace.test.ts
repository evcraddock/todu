import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { openPlanningWorkspace } from "./planning-workspace.js";

test("restores the selected quarter and unfinished goal exactly after reopening the store", () => {
  const directory = mkdtempSync(join(tmpdir(), "todu-quarter-workspace-"));
  try {
    const initial = openPlanningWorkspace(directory);
    const draft = {
      screen: "planning",
      step: 1,
      focusIds: ["demo", "test"],
      goals: { test: "draft" },
    };
    initial.write("selection", "2027-Q1");
    initial.write("categories", [{ id: "music", name: "Creative life" }]);
    initial.write("2027-Q1", draft);
    initial.write("2026-Q4", { screen: "menu", step: 0 });
    const reopened = openPlanningWorkspace(directory);
    expect(reopened.read("selection")).toBe("2027-Q1");
    expect(reopened.read("categories")).toEqual([{ id: "music", name: "Creative life" }]);
    expect(reopened.read("2027-Q1")).toEqual(draft);
    reopened.write("2027-Q1", null);
    expect(openPlanningWorkspace(directory).read("2027-Q1")).toBeNull();
    expect(openPlanningWorkspace(directory).read("2026-Q4")).toEqual({ screen: "menu", step: 0 });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("persists weekly wizard state independently of quarter drafts", () => {
  const directory = mkdtempSync(join(tmpdir(), "todu-week-workspace-"));
  try {
    const initial = openPlanningWorkspace(directory);
    const draft = {
      page: "edit",
      step: 2,
      draft: {
        minimum: "Finish the report",
        focusProjects: [{ id: "demo", name: "Demo" }],
        taskIds: [],
      },
      projectFilter: { priority: "high" },
    };
    initial.write("week-selection", "2026-12-20");
    initial.write("week:2026-12-20", draft);
    initial.write("2026-Q4", { screen: "plan" });
    const reopened = openPlanningWorkspace(directory);
    expect(reopened.read("week-selection")).toBe("2026-12-20");
    expect(reopened.read("week:2026-12-20")).toEqual(draft);
    expect(reopened.read("week:2026-12-13")).toBeUndefined();
    reopened.write("week:2026-12-20", null);
    const afterFinish = openPlanningWorkspace(directory);
    expect(afterFinish.read("week:2026-12-20")).toBeUndefined();
    expect(afterFinish.read("2026-Q4")).toEqual({ screen: "plan" });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
