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
