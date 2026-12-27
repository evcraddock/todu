import {
  createActorId,
  createIntegrationBindingId,
  createProjectId,
  createTaskId,
  ok,
  type Task,
} from "@todu/core";
import { describe, expect, it, vi } from "vitest";
import { getWeekEvidence, summarizeQuarterHabit } from "./quarter-review-evidence.js";

it("gathers a first week from one public task list and reads details only for estimated completions", async () => {
  const done: Task = {
    id: createTaskId("done"),
    title: "Finished",
    projectId: createProjectId("project"),
    status: "done",
    priority: "medium",
    assigneeActorIds: [],
    assignees: [],
    labels: [],
    createdAt: "2026-12-12T00:00:00.000Z",
    updatedAt: "2026-12-22T12:00:00.000Z",
  };
  const list = vi.fn(async () =>
    ok<Task[]>([
      done,
      { ...done, id: createTaskId("reopened"), status: "active" },
      { ...done, id: createTaskId("old"), updatedAt: done.createdAt },
      { ...done, id: createTaskId("canceled"), status: "canceled" },
    ]),
  );
  const get = vi.fn(async () =>
    ok({
      ...done,
      description: "Not approved",
      descriptionApproval: {
        state: "pendingApproval" as const,
        sourceBindingId: createIntegrationBindingId("ibind-test"),
        sourceActorId: createActorId("actor-user"),
      },
    }),
  );
  const empty = async () => ok([]);
  const evidence = await getWeekEvidence(
    {
      task: { list, get },
      project: { list: empty },
      note: { list: empty },
      habit: { list: empty, history: empty },
    },
    "2026-12-20",
    "UTC",
  );

  expect(list).toHaveBeenCalledOnce();
  expect(get).toHaveBeenCalledExactlyOnceWith(done.id);
  expect(evidence.completedTasks).toMatchObject([{ source: done.id, description: null }]);
  expect(evidence.canceledTasks).toMatchObject([{ source: "canceled" }]);
  expect(evidence.evidenceLimits).toContainEqual(expect.stringContaining("1 unapproved task"));
});

describe("quarter habit evidence", () => {
  it("counts scheduled check-ins and does not extend streaks beyond the quarter", () => {
    const history = [
      ["2026-09-30", true, true],
      ["2026-10-02", true, true],
      ["2026-10-04", false, false],
      ["2026-10-05", true, true],
      ["2026-10-07", true, false],
      ["2026-10-08", true, true],
      ["2027-01-03", true, true],
    ].map(([date, scheduled, completed]) => ({
      date: String(date),
      scheduled: Boolean(scheduled),
      completed: Boolean(completed),
    }));
    expect(summarizeQuarterHabit(history, "2026-10-01", "2026-12-31")).toEqual({
      scheduledOpportunities: 4,
      checkIns: 3,
      completionRate: 0.75,
      longestStreak: 2,
    });
  });
});
