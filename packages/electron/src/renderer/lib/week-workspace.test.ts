/**
 * @vitest-environment jsdom
 */
import { afterEach, expect, it, vi } from "vitest";
import { readWeekWorkspace, type WeekWorkspace, weekDraft } from "./week-workspace.js";

const week = "2026-12-27";
const art = { id: "art", name: "Art" };
const rest = { id: "rest", name: "Rest" };
const workspace: WeekWorkspace = {
  page: "alignment",
  step: 4,
  projectPages: true,
  categoryCount: 2,
  projectFilter: {},
  alignment: { markdown: "Previous check" },
  draft: {
    minimum: "Protect a free evening.",
    taskIds: [],
    focusProjects: [],
    lifeCategories: [
      { ...art, intent: "Draw." },
      { ...rest, intent: "Read." },
    ],
  },
};

afterEach(() => vi.unstubAllGlobals());

it("retains a completed category walkthrough until the configured list changes", () => {
  vi.stubGlobal("todu", { planning: { readWorkspace: () => workspace } });
  expect(readWeekWorkspace(week, [art, rest])).toEqual(workspace);
  const renamed = { ...rest, name: "Downtime" };
  const added = { id: "community", name: "Community" };
  const resumed = readWeekWorkspace(week, [renamed, added]);
  expect(resumed?.page).toBe("edit");
  expect(resumed?.step).toBe(2);
  expect(resumed?.alignment).toBeUndefined();
  expect(resumed?.draft.lifeCategories).toEqual([
    { ...renamed, intent: "Read." },
    { ...added, intent: "" },
    { ...art, intent: "Draw." },
  ]);
});

it("retains written intentions across repeated replacements of the entire Settings list", () => {
  const snapshot = (generation: number) =>
    Array.from({ length: 24 }, (_, index) => ({
      id: `area-${generation}-${index}`,
      name: `Area ${index}`,
      intent: `Plan ${generation} for ${index}`,
    }));
  const original = { ...workspace.draft, lifeCategories: snapshot(1) };
  const revised = weekDraft(original, snapshot(2));
  for (const item of revised.lifeCategories.slice(0, 24)) item.intent = `Plan for ${item.id}`;
  const current = weekDraft(revised, snapshot(3));
  expect(current.lifeCategories).toHaveLength(72);
  expect(current.lifeCategories.slice(24)).toEqual(revised.lifeCategories);
  expect(current.lifeCategories.slice(48)).toEqual(original.lifeCategories);
});

it("keeps a paused legacy minimum and project intentions while resuming at the first category", () => {
  const draft = {
    minimum: workspace.draft.minimum,
    focusProjects: [{ id: "one", name: "First", intent: "Ship it." }],
    taskIds: ["selected"],
  };
  vi.stubGlobal("todu", {
    planning: {
      readWorkspace: () => ({
        page: "edit",
        paused: true,
        step: 3,
        projectPages: true,
        draft,
      }),
    },
  });
  expect(readWeekWorkspace(week, [art])).toMatchObject({
    page: "edit",
    paused: true,
    step: 3,
    draft: { ...draft, lifeCategories: [{ ...art, intent: "" }] },
  });
});
