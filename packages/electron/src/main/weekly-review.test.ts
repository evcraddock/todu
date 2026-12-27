import type { Todu } from "@todu/engine";
import { describe, expect, it, vi } from "vitest";
import { parseWeeklyReview, weeklyReviewInput } from "./weekly-review.js";

const categories = [{ id: "people", name: "My people" }];
const pending = { state: "pendingApproval" };
const ok = (value: unknown) => ({ ok: true, value });
function fixture() {
  const base = { projectId: "other", title: "Research", status: "active", labels: [] };
  const health = { ...base, title: "Weekly health review", status: "done" };
  const tasks = [
    { ...base, id: "book", status: "inprogress", labels: ["book", "reading"] },
    { ...base, id: "finished", status: "done" },
    { ...base, id: "stopped", status: "canceled" },
    { ...base, id: "waiting", status: "waiting" },
    { ...base, id: "unscheduled", projectId: "focus" },
    { ...base, id: "irrelevant", title: "Unrelated private task" },
    { ...health, id: "older", scheduledDate: "2026-12-20" },
    { ...health, id: "assessment", scheduledDate: "2026-12-27" },
  ];
  const get = vi.fn(async (id: string) =>
    ok(
      id === "waiting"
        ? { description: "Private description", descriptionApproval: pending }
        : { description: `Context for ${id}` },
    ),
  );
  const listNotes = vi.fn(async () =>
    ok([
      { id: "summary", content: "Weekly health trend" },
      { id: "hidden", content: "Private note", contentApproval: pending },
    ]),
  );
  const streak = vi.fn(async () => ok({ current: 9, longest: 21 }));
  const todu = {
    task: { list: async () => ok(tasks), get },
    project: { list: async () => ok([{ id: "other", name: "Outside the plan" }]) },
    habit: {
      list: async () =>
        ok([
          { id: "reading", projectId: "other", timezone: "UTC", startDate: "2020-01-01" },
          { id: "paused", paused: true },
        ]),
      streak,
    },
    note: { list: listNotes },
  } as unknown as Todu;
  const evidence = {
    bounds: { last: "2026-12-26" },
    newProjects: [],
    completedTasks: [{ source: "finished", description: "Approved", completedAt: "2026-12-24" }],
    canceledTasks: [{ source: "stopped", canceledAt: "2026-12-22" }],
    scheduledTasks: [{ source: "finished" }],
    taskComments: ["book", "book", "finished", "stopped", "waiting", "deleted"].map(
      (taskId, i) => ({
        taskId,
        source: `note-${i}`,
        content: `Work ${i}`,
      }),
    ),
    habits: [
      { source: "reading", longestStreak: 4 },
      { source: "paused", checkIns: 3, longestStreak: 2 },
    ],
  } as unknown as Parameters<typeof weeklyReviewInput>[1];
  return { todu, evidence, tasks, listNotes, get, streak };
}

describe("whole-week evidence", () => {
  it.each([true, false])(
    "groups actual work independently of focus (plan: %s)",
    async (planned) => {
      const { todu, evidence, listNotes, get, streak } = fixture();
      const plan = planned
        ? {
            minimum: "Call home",
            focusProjects: [{ id: "focus", name: "Home" }],
            taskIds: ["unscheduled"],
          }
        : null;
      const input = await weeklyReviewInput(todu, evidence, plan, null, categories);
      expect(input.originalPlan).toEqual(plan);
      expect(input.projects).toEqual([
        {
          id: "other",
          name: "Outside the plan",
          taskIds: ["book", "finished", "stopped", "waiting"],
          taskCount: 4,
        },
      ]);
      expect(input.evidence.tasks.some((task) => task.id === "unscheduled")).toBe(planned);
      expect(input.evidence.tasks[0]).toMatchObject({
        id: "book",
        inProgressReading: true,
        description: "Context for book",
        comments: [{ content: "Work 0" }, { content: "Work 1" }],
      });
      expect(input.evidence.tasks[1]).toMatchObject({
        description: "Approved",
        estimatedCompletedAt: "2026-12-24",
      });
      expect(input.evidence.tasks[2]).toMatchObject({
        currentStatus: "canceled",
        comments: [{ content: "Work 3" }],
      });
      expect(input.evidence.tasks[3]).toMatchObject({
        currentStatus: "waiting",
        comments: [{ content: "Work 4" }],
      });
      expect(input.evidence.unmatchedComments).toMatchObject([{ content: "Work 5" }]);
      expect(get.mock.calls.flat()).toEqual(["book", "stopped", "waiting"]);
      expect(listNotes).toHaveBeenCalledExactlyOnceWith({
        entityType: "task",
        entityId: "assessment",
      });
      expect(input.evidence.weeklyHealthReview?.comments).toMatchObject([
        { content: "Weekly health trend" },
      ]);
      expect(JSON.stringify(input)).not.toMatch(/Private|Unrelated private/);
      expect(streak).toHaveBeenCalledExactlyOnceWith("reading");
      expect(input.evidence.habits).toMatchObject([
        {
          longestStreakInWeek: 4,
          streakAtReview: { asOf: expect.any(String), current: 9, longest: 21 },
        },
        {
          source: "paused",
          checkIns: 3,
          longestStreakInWeek: 2,
          pausedAtReview: true,
          streakAtReview: null,
        },
      ]);
    },
  );

  it("keeps a Saturday comment's project link when its assessment finishes Sunday", async () => {
    const { todu, tasks, evidence } = fixture();
    Object.assign(tasks.at(-1) ?? {}, { projectId: "health" });
    Object.assign(evidence.taskComments[0], {
      source: "summary",
      taskId: "assessment",
      date: "2026-12-26T22:00:00Z",
      content: "Weekly health trend",
    });
    const input = await weeklyReviewInput(todu, evidence, null, null, categories);
    expect(input.projects).toContainEqual(
      expect.objectContaining({
        id: "health",
        taskIds: ["assessment"],
        taskCount: 1,
      }),
    );
    expect(JSON.stringify(input).match(/Weekly health trend/g)).toHaveLength(1);
  });

  it("does not borrow a previous or unfinished health assessment", async () => {
    const { todu, tasks, evidence, listNotes } = fixture();
    Object.assign(tasks.at(-1) ?? {}, { status: "inprogress" });
    const input = await weeklyReviewInput(todu, evidence, null, null, categories);
    expect(input.evidence.weeklyHealthReview).toBeNull();
    expect(listNotes).not.toHaveBeenCalled();
  });
});

it("uses trusted project links and rejects incomplete replacement reports", () => {
  const projects = [{ id: "project", name: "My project", taskIds: ["demo"], taskCount: 1 }];
  const input = { projects, categories, originalPlan: null, quarterlyPlan: null };
  const raw = {
    overview: "Overview",
    journal: "Memories",
    lookingAhead: "Decisions",
    focusAlignment: "Unsupported",
    projects: [{ id: "project", name: "Forged", taskIds: ["wrong"], summary: "Progress" }],
    categories: [{ id: "people", rating: "Excellent", summary: "Connected" }],
  };
  const parse = (change: object) =>
    parseWeeklyReview(JSON.stringify({ ...raw, ...change }), input, "test");
  expect(parse({})).toMatchObject({
    projects: [{ ...projects[0], summary: "Progress" }],
    categories: [{ ...categories[0], rating: "No quarterly goal set", summary: "Connected" }],
  });
  expect(parse({})).not.toHaveProperty("focusAlignment");
  for (const change of [
    { lookingAhead: " " },
    { projects: [] },
    { categories: [{ id: "wrong", summary: "Oops" }] },
    { categories: [...raw.categories, ...raw.categories] },
  ]) {
    expect(() => parse(change)).toThrow();
  }
});
