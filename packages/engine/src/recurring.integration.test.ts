import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createProjectId,
  createRecurringId,
  generateScheduledTaskId,
  type ProjectId,
  type RecurringId,
} from "@todu/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTodu } from "./index.js";
import { createRecurringNamespace } from "./recurring.js";
import * as schedule from "./schedule.js";
import { todayInTimezone } from "./schedule.js";
import { clearProcessors } from "./scheduling.js";
import { initBootstrapStorage } from "./storage.js";
import { createTaskNamespace } from "./tasks.js";
import type { Todu } from "./todu.js";

describe("recurring templates", () => {
  let todu: Todu;
  let tmpDir: string;
  let projectId: ProjectId;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "todu-recurring-"));
    clearProcessors();
    todu = await createTodu({ storagePath: tmpDir });

    // Create a project for templates to reference
    const result = await todu.project.create({ name: "Test Project" });
    expect(result.ok).toBe(true);
    if (result.ok) projectId = result.value.id;
  });

  afterEach(async () => {
    await todu.close();
    await new Promise((r) => setTimeout(r, 50));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  describe("CRUD", () => {
    it("creates a recurring template", async () => {
      const result = await todu.recurring.create({
        title: "Daily standup",
        schedule: "FREQ=DAILY",
        timezone: "America/Chicago",
        startDate: "2026-02-01",
        projectId,
      });

      expect(result.ok).toBe(true);
      if (!result.ok) return;

      expect(result.value.title).toBe("Daily standup");
      expect(result.value.schedule).toBe("FREQ=DAILY");
      expect(result.value.timezone).toBe("America/Chicago");
      expect(result.value.projectId).toBe(projectId);
      expect(result.value.paused).toBe(false);
      expect(result.value.priority).toBe("medium");
      expect(result.value.labels).toEqual([]);
      expect(result.value.missPolicy).toBe("accumulate");
      expect(result.value.skippedDates).toEqual([]);
      expect(result.value.id).toMatch(/^rec-/);
    });

    it("creates a template with all optional fields", async () => {
      const result = await todu.recurring.create({
        title: "Weekly review",
        schedule: "FREQ=WEEKLY;BYDAY=FR",
        timezone: "UTC",
        startDate: "2026-02-01",
        projectId,
        description: "End of week review",
        labels: ["work"],
        priority: "high",
        endDate: "2099-12-31",
        missPolicy: "rollForward",
      });

      expect(result.ok).toBe(true);
      if (!result.ok) return;

      expect(result.value.description).toBe("End of week review");
      expect(result.value.labels).toEqual(["work"]);
      expect(result.value.priority).toBe("high");
      expect(result.value.endDate).toBe("2099-12-31");
      expect(result.value.missPolicy).toBe("rollForward");
    });

    it("rejects invalid RRULE", async () => {
      const result = await todu.recurring.create({
        title: "Bad rule",
        schedule: "FREQ=HOURLY",
        timezone: "UTC",
        startDate: "2026-02-01",
        projectId,
      });

      expect(result.ok).toBe(false);
    });

    it("rejects invalid timezone", async () => {
      const result = await todu.recurring.create({
        title: "Bad tz",
        schedule: "FREQ=DAILY",
        timezone: "Fake/Zone",
        startDate: "2026-02-01",
        projectId,
      });

      expect(result.ok).toBe(false);
    });

    it("rejects nonexistent project", async () => {
      const result = await todu.recurring.create({
        title: "No project",
        schedule: "FREQ=DAILY",
        timezone: "UTC",
        startDate: "2026-02-01",
        projectId: createProjectId("nonexistent"),
      });

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.type).toBe("not-found");
    });

    it("rejects endDate before startDate", async () => {
      const result = await todu.recurring.create({
        title: "Bad dates",
        schedule: "FREQ=DAILY",
        timezone: "UTC",
        startDate: "2026-06-01",
        endDate: "2026-01-01",
        projectId,
      });

      expect(result.ok).toBe(false);
    });

    it("lists templates", async () => {
      await todu.recurring.create({
        title: "Template A",
        schedule: "FREQ=DAILY",
        timezone: "UTC",
        startDate: "2026-02-01",
        projectId,
      });
      await todu.recurring.create({
        title: "Template B",
        schedule: "FREQ=WEEKLY;BYDAY=MO",
        timezone: "UTC",
        startDate: "2026-02-01",
        projectId,
      });

      const result = await todu.recurring.list();
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.value).toHaveLength(2);
    });

    it("filters list by paused status", async () => {
      const createResult = await todu.recurring.create({
        title: "Active one",
        schedule: "FREQ=DAILY",
        timezone: "UTC",
        startDate: "2026-02-01",
        projectId,
      });
      expect(createResult.ok).toBe(true);

      await todu.recurring.create({
        title: "Will be paused",
        schedule: "FREQ=DAILY",
        timezone: "UTC",
        startDate: "2026-02-01",
        projectId,
      });

      // Pause the second one
      const listAll = await todu.recurring.list();
      if (listAll.ok) {
        const second = listAll.value.find((t) => t.title === "Will be paused");
        if (second) await todu.recurring.pause(second.id);
      }

      const activeOnly = await todu.recurring.list({ paused: false });
      expect(activeOnly.ok).toBe(true);
      if (activeOnly.ok) {
        expect(activeOnly.value).toHaveLength(1);
        expect(activeOnly.value[0].title).toBe("Active one");
      }
    });

    it("filters list by search", async () => {
      await todu.recurring.create({
        title: "Weekly Review",
        projectId,
        schedule: "FREQ=WEEKLY;BYDAY=FR",
        timezone: "UTC",
        startDate: "2026-01-01",
      });
      await todu.recurring.create({
        title: "Daily Standup",
        projectId,
        schedule: "FREQ=DAILY",
        timezone: "UTC",
        startDate: "2026-01-01",
      });

      const result = await todu.recurring.list({ search: "review" });
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).toHaveLength(1);
        expect(result.value[0].title).toBe("Weekly Review");
      }
    });

    it("gets a template by ID", async () => {
      const createResult = await todu.recurring.create({
        title: "Get me",
        schedule: "FREQ=DAILY",
        timezone: "UTC",
        startDate: "2026-02-01",
        projectId,
      });
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const getResult = await todu.recurring.get(createResult.value.id);
      expect(getResult.ok).toBe(true);
      if (getResult.ok) {
        expect(getResult.value.title).toBe("Get me");
      }
    });

    it("returns not-found for nonexistent ID", async () => {
      const result = await todu.recurring.get("rec-nonexistent" as RecurringId);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.type).toBe("not-found");
    });

    it("updates a template", async () => {
      const createResult = await todu.recurring.create({
        title: "Original",
        schedule: "FREQ=DAILY",
        timezone: "UTC",
        startDate: "2026-02-01",
        projectId,
      });
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const updateResult = await todu.recurring.update(createResult.value.id, {
        title: "Updated",
        priority: "high",
        missPolicy: "rollForward",
      });

      expect(updateResult.ok).toBe(true);
      if (updateResult.ok) {
        expect(updateResult.value.title).toBe("Updated");
        expect(updateResult.value.priority).toBe("high");
        expect(updateResult.value.missPolicy).toBe("rollForward");
      }
    });

    it("deletes a template", async () => {
      const createResult = await todu.recurring.create({
        title: "Delete me",
        schedule: "FREQ=DAILY",
        timezone: "UTC",
        startDate: "2026-02-01",
        projectId,
      });
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const deleteResult = await todu.recurring.delete(createResult.value.id);
      expect(deleteResult.ok).toBe(true);

      const listResult = await todu.recurring.list();
      expect(listResult.ok).toBe(true);
      if (listResult.ok) expect(listResult.value).toHaveLength(0);
    });

    it("pauses and resumes a template", async () => {
      const createResult = await todu.recurring.create({
        title: "Pausable",
        schedule: "FREQ=DAILY",
        timezone: "UTC",
        startDate: "2026-02-01",
        projectId,
      });
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const pauseResult = await todu.recurring.pause(createResult.value.id);
      expect(pauseResult.ok).toBe(true);
      if (pauseResult.ok) expect(pauseResult.value.paused).toBe(true);

      const resumeResult = await todu.recurring.resume(createResult.value.id);
      expect(resumeResult.ok).toBe(true);
      if (resumeResult.ok) expect(resumeResult.value.paused).toBe(false);
    });
  });

  describe("task generation", () => {
    it("generates a task via early materialization", async () => {
      const createResult = await todu.recurring.create({
        title: "Standup",
        schedule: "FREQ=DAILY",
        timezone: "UTC",
        startDate: "2026-02-01",
        projectId,
        priority: "high",
        labels: ["meeting"],
        description: "Daily standup notes",
      });
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const genResult = await todu.recurring.generate(createResult.value.id, "2026-03-15");
      expect(genResult.ok).toBe(true);
      if (!genResult.ok) return;

      expect(genResult.value.title).toBe("Standup");
      expect(genResult.value.priority).toBe("high");
      expect(genResult.value.labels).toEqual(["meeting"]);
      expect(genResult.value.scheduledDate).toBe("2026-03-15");
      expect(genResult.value.templateId).toBe(createResult.value.id);
      expect(genResult.value.projectId).toBe(projectId);
      expect(genResult.value.id).toMatch(/^sched-/);
    });

    it("early materialization is idempotent", async () => {
      const createResult = await todu.recurring.create({
        title: "Standup",
        schedule: "FREQ=DAILY",
        timezone: "UTC",
        startDate: "2026-02-01",
        projectId,
      });
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const gen1 = await todu.recurring.generate(createResult.value.id, "2026-03-15");
      const gen2 = await todu.recurring.generate(createResult.value.id, "2026-03-15");

      expect(gen1.ok).toBe(true);
      expect(gen2.ok).toBe(true);
      if (gen1.ok && gen2.ok) {
        expect(gen1.value.id).toBe(gen2.value.id);
      }

      // Only one task in the list
      const tasks = await todu.task.list({ projectId });
      expect(tasks.ok).toBe(true);
      if (tasks.ok) {
        const scheduledTasks = tasks.value.filter((t) => t.scheduledDate === "2026-03-15");
        expect(scheduledTasks).toHaveLength(1);
      }
    });

    it("rejects generation for non-occurrence date", async () => {
      // Weekly on Monday only
      const createResult = await todu.recurring.create({
        title: "Monday thing",
        schedule: "FREQ=WEEKLY;BYDAY=MO",
        timezone: "UTC",
        startDate: "2026-02-02",
        projectId,
      });
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      // Feb 10 is Tuesday — not a Monday
      const genResult = await todu.recurring.generate(createResult.value.id, "2026-02-10");
      expect(genResult.ok).toBe(false);
    });

    it("does not auto-process recurring on startup and still supports manual processing", async () => {
      const createResult = await todu.recurring.create({
        title: "Overdue daily",
        schedule: "FREQ=DAILY",
        timezone: "UTC",
        startDate: "2020-01-01",
        projectId,
      });
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      await todu.close();
      await new Promise((r) => setTimeout(r, 50));
      todu = await createTodu({ storagePath: tmpDir });

      const beforeManualProcess = await todu.task.list({ projectId });
      expect(beforeManualProcess.ok).toBe(true);
      if (!beforeManualProcess.ok) return;
      expect(beforeManualProcess.value).toHaveLength(0);

      const processResult = await todu.recurring.process();
      expect(processResult.ok).toBe(true);
      if (!processResult.ok) return;
      expect(processResult.value.length).toBeGreaterThan(0);

      const afterManualProcess = await todu.task.list({ projectId });
      expect(afterManualProcess.ok).toBe(true);
      if (!afterManualProcess.ok) return;
      expect(afterManualProcess.value.length).toBeGreaterThan(0);
    });

    it("deterministic ID matches expected format", async () => {
      const createResult = await todu.recurring.create({
        title: "Test",
        schedule: "FREQ=DAILY",
        timezone: "UTC",
        startDate: "2026-02-01",
        projectId,
      });
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const genResult = await todu.recurring.generate(createResult.value.id, "2026-03-15");
      expect(genResult.ok).toBe(true);
      if (genResult.ok) {
        expect(genResult.value.id).toMatch(/^sched-[0-9a-f]{12}$/);
      }
    });
  });

  describe("skip list", () => {
    it("deleting a generated task adds to skip list", async () => {
      const createResult = await todu.recurring.create({
        title: "Skippable",
        schedule: "FREQ=DAILY",
        timezone: "UTC",
        startDate: "2026-02-01",
        projectId,
      });
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      // Generate a task
      const genResult = await todu.recurring.generate(createResult.value.id, "2026-03-15");
      expect(genResult.ok).toBe(true);
      if (!genResult.ok) return;

      // Delete the task
      const deleteResult = await todu.task.delete(genResult.value.id);
      expect(deleteResult.ok).toBe(true);

      // Check skip list
      const getResult = await todu.recurring.get(createResult.value.id);
      expect(getResult.ok).toBe(true);
      if (getResult.ok) {
        expect(getResult.value.skippedDates).toContain("2026-03-15");
      }
    });
  });

  describe("local Sunday recurrences", () => {
    const sunday = {
      title: "Sunday review",
      schedule: "FREQ=WEEKLY;BYDAY=SU",
      timezone: "America/Chicago",
      startDate: "2026-07-05",
    };

    // Keep storage's clock monotonic while testing past and future scheduling dates.
    let now: Date;
    beforeEach(() => {
      now = new Date("2026-12-31T18:00:00Z");
      vi.spyOn(schedule, "todayInTimezone").mockImplementation((timeZone) =>
        new Intl.DateTimeFormat("en-CA", { timeZone }).format(now),
      );
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("stores the same Sunday as upcoming and manual generation", async () => {
      const result = await todu.recurring.create({ ...sunday, projectId });
      if (!result.ok) throw new Error(JSON.stringify(result.error));
      const { id, nextDue } = result.value;
      expect(nextDue).toBe("2027-01-03");
      expect(await todu.recurring.upcoming({ templateId: id, days: 3 })).toMatchObject({
        ok: true,
        value: [{ date: nextDue }],
      });
      expect((await todu.recurring.generate(id, "2027-01-02")).ok).toBe(false);
      expect(await todu.recurring.generate(id, nextDue)).toMatchObject({
        ok: true,
        value: { scheduledDate: nextDue },
      });
    });

    it("rejects an exhausted schedule instead of generating months of historical tasks", async () => {
      expect(
        await todu.recurring.create({ ...sunday, projectId, endDate: "2027-01-02" }),
      ).toMatchObject({
        ok: false,
        error: { type: "validation", field: "schedule" },
      });
      expect(await todu.recurring.list()).toEqual({ ok: true, value: [] });
      expect(await todu.recurring.process()).toEqual({ ok: true, value: [] });

      const created = await todu.recurring.create({ ...sunday, projectId, endDate: "2027-01-03" });
      if (!created.ok) throw new Error(JSON.stringify(created.error));
      const { id } = created.value;
      await todu.recurring.pause(id);
      now = new Date("2027-01-04T18:00:00Z");
      expect((await todu.recurring.resume(id)).ok).toBe(false);
      expect((await todu.recurring.update(id, { paused: false })).ok).toBe(false);
      expect(await todu.recurring.get(id)).toMatchObject({ ok: true, value: { paused: true } });
      expect(await todu.recurring.process()).toEqual({ ok: true, value: [] });
    });

    it("uses the first matching weekday when a future start date is not a Sunday", async () => {
      expect(
        await todu.recurring.create({ ...sunday, startDate: "2027-01-02", projectId }),
      ).toMatchObject({ ok: true, value: { nextDue: "2027-01-03" } });
    });

    it("recalculates from local today when a paused template is reactivated by update", async () => {
      const result = await todu.recurring.create({ ...sunday, projectId });
      if (!result.ok) throw new Error(JSON.stringify(result.error));
      const { id } = result.value;
      await todu.recurring.pause(id);
      // Already Monday in UTC, still Sunday in Chicago.
      now = new Date("2027-01-11T02:00:00Z");
      expect(await todu.recurring.update(id, { paused: false })).toMatchObject({
        ok: true,
        value: { paused: false, nextDue: "2027-01-10" },
      });
    });

    it.each([
      ["Australia/Sydney", "2026-07-05", sunday.schedule],
      ["Europe/Berlin", "2026-03-29", sunday.schedule],
      ["Europe/Berlin", "2026-07-05", "FREQ=WEEKLY;BYDAY=SU;BYHOUR=23"],
    ])(
      "repairs a late %s cursor without skipping Sunday or rewinding a Chicago cursor",
      async (timezone, startDate, rule) => {
        now = new Date("2026-10-22T01:00:00Z");
        await todu.close();
        const storage = await initBootstrapStorage(tmpDir);
        try {
          const recurring = createRecurringNamespace(storage.catalog, storage.repo);
          await recurring.create({ ...sunday, projectId, timezone, startDate, schedule: rule });
          await recurring.create({ ...sunday, projectId, schedule: "FREQ=WEEKLY;BYDAY=FR,SU" });
          storage.catalog.change((doc) => {
            doc.recurringTemplates[0].nextDue = "2026-10-26";
            doc.recurringTemplates[1].nextDue = "2026-11-07";
          });
          expect(await recurring.process()).toEqual({ ok: true, value: [] });
          expect(storage.catalog.doc().recurringTemplates.map((t) => t.nextDue)).toEqual([
            "2026-10-25",
            "2026-11-08",
          ]);
        } finally {
          await storage.close();
        }
      },
    );

    it.each([
      ["America/Chicago", sunday.schedule],
      ["Europe/Berlin", "FREQ=WEEKLY"],
    ])(
      "preserves legacy Saturday task IDs and skips after repairing to Sunday in %s",
      async (timezone, rule) => {
        await todu.close();
        const storage = await initBootstrapStorage(tmpDir);
        try {
          const recurring = createRecurringNamespace(storage.catalog, storage.repo);
          const tasks = createTaskNamespace(storage.catalog, storage.repo);
          for (const missPolicy of ["accumulate", "rollForward"] as const) {
            await recurring.create({ ...sunday, projectId, missPolicy, timezone, schedule: rule });
          }
          const [existing, skipped] = storage.catalog.doc().recurringTemplates;
          // Seed the old deterministic Saturday IDs using the same task generation path.
          storage.catalog.change((doc) => {
            for (const t of doc.recurringTemplates) t.schedule = "FREQ=WEEKLY;BYDAY=SA";
          });
          const original = await recurring.generate(existing.id, "2027-01-02");
          const deleted = await recurring.generate(skipped.id, "2027-01-02");
          if (!original.ok || !deleted.ok) throw new Error("Could not seed Saturday tasks");
          expect((await tasks.update(original.value.id, { scheduledDate: "2027-01-03" })).ok).toBe(
            true,
          );
          expect((await tasks.delete(deleted.value.id)).ok).toBe(true);
          storage.catalog.change((doc) => {
            for (const t of doc.recurringTemplates) {
              t.schedule = rule;
              t.nextDue = "2027-01-02";
              delete t.calendarNextDue;
            }
          });
          expect(await recurring.process()).toEqual({ ok: true, value: [] });
          now = new Date("2027-01-03T18:00:00Z");
          expect((await recurring.process()).ok).toBe(true);
          expect(await recurring.generate(existing.id, "2027-01-03")).toMatchObject({
            ok: true,
            value: { id: original.value.id },
          });
          expect(await tasks.list({ projectId })).toMatchObject({
            ok: true,
            value: [{ id: original.value.id, scheduledDate: "2027-01-03" }],
          });
          expect(storage.catalog.doc().recurringTemplates.map((t) => t.nextDue)).toEqual([
            "2027-01-10",
            "2027-01-10",
          ]);
        } finally {
          await storage.close();
        }
      },
    );

    it("returns an occurrence synced into a replacement list during manual generation", async () => {
      await todu.close();
      const storage = await initBootstrapStorage(tmpDir);
      try {
        const recurring = createRecurringNamespace(storage.catalog, storage.repo);
        const tasks = createTaskNamespace(storage.catalog, storage.repo);
        const created = await recurring.create({ ...sunday, projectId });
        if (!created.ok) throw new Error(JSON.stringify(created.error));
        const { id } = created.value;
        const date = "2027-01-03";
        const taskId = generateScheduledTaskId(id, date);
        await tasks.create({ title: "Old list", projectId });
        storage.catalog.change((doc) => {
          doc.recurringTemplates[0].skippedDates.push(date);
        });
        const find = storage.repo.find.bind(storage.repo);
        const spy = vi.spyOn(storage.repo, "find").mockImplementationOnce(async (...args) => {
          const old = await find(...args);
          storage.catalog.change((doc) => {
            delete doc.taskListDocIds[projectId];
          });
          await tasks.create(
            { title: "Synced Sunday", projectId, scheduledDate: date },
            taskId,
            id,
          );
          return old;
        });
        const result = await recurring.generate(id, date);
        spy.mockRestore();
        expect(result).toMatchObject({ ok: true, value: { id: taskId, title: "Synced Sunday" } });
        expect(await tasks.list({ projectId })).toMatchObject({
          ok: true,
          value: [{ id: taskId }],
        });
        expect((await tasks.delete(taskId)).ok).toBe(true);
        expect(await recurring.generate(id, date)).toMatchObject({
          ok: true,
          value: { id: taskId },
        });
      } finally {
        await storage.close();
      }
    });

    it("does not advance past a task found only in a detached task list", async () => {
      await todu.close();
      const storage = await initBootstrapStorage(tmpDir);
      try {
        const recurring = createRecurringNamespace(storage.catalog, storage.repo);
        const tasks = createTaskNamespace(storage.catalog, storage.repo);
        const created = await recurring.create({ ...sunday, projectId });
        if (!created.ok) throw new Error(JSON.stringify(created.error));
        const { id } = created.value;
        const oldId = generateScheduledTaskId(id, "2027-01-02");
        expect(
          (
            await tasks.create(
              { title: "Old Saturday", projectId, scheduledDate: "2027-01-02" },
              oldId,
              id,
            )
          ).ok,
        ).toBe(true);
        storage.catalog.change((doc) => {
          doc.recurringTemplates[0].nextDue = "2027-01-02";
          delete doc.recurringTemplates[0].calendarNextDue;
        });
        now = new Date("2027-01-03T18:00:00Z");
        const find = storage.repo.find.bind(storage.repo);
        const spy = vi.spyOn(storage.repo, "find").mockImplementationOnce(async (...args) => {
          const old = await find(...args);
          storage.catalog.change((doc) => {
            delete doc.taskListDocIds[projectId];
          });
          await tasks.create({ title: "Replacement", projectId });
          return old;
        });
        const first = await recurring.process();
        spy.mockRestore();
        expect(first).toEqual({ ok: true, value: [] });
        expect(storage.catalog.doc().recurringTemplates[0].nextDue).toBe("2027-01-03");
        expect(await recurring.process()).toMatchObject({
          ok: true,
          value: [{ scheduledDate: "2027-01-03", id: generateScheduledTaskId(id, "2027-01-03") }],
        });
        expect(storage.catalog.doc().recurringTemplates[0].nextDue).toBe("2027-01-10");
      } finally {
        await storage.close();
      }
    });

    it.each(["accumulate", "rollForward"] as const)(
      "retries a failed %s insertion when the task-list mapping changes",
      async (missPolicy) => {
        await todu.close();
        const storage = await initBootstrapStorage(tmpDir);
        try {
          const recurring = createRecurringNamespace(storage.catalog, storage.repo);
          const tasks = createTaskNamespace(storage.catalog, storage.repo);
          await tasks.create({ title: "Seed the task list", projectId });
          await recurring.create({ ...sunday, projectId, missPolicy });
          storage.catalog.change((doc) => {
            doc.recurringTemplates[0].nextDue = "2027-01-02";
            delete doc.recurringTemplates[0].calendarNextDue;
          });
          now = new Date("2027-01-03T18:00:00Z");
          const find = storage.repo.find.bind(storage.repo);
          let calls = 0;
          const spy = vi.spyOn(storage.repo, "find").mockImplementation(async (...args) => {
            if (++calls === 2) {
              storage.catalog.change((doc) => {
                delete doc.taskListDocIds[projectId];
              });
            }
            return find(...args);
          });
          const first = await recurring.process();
          spy.mockRestore();
          expect(calls).toBeGreaterThanOrEqual(2);
          expect(first).toEqual({ ok: true, value: [] });
          expect(storage.catalog.doc().recurringTemplates[0].nextDue).toBe("2027-01-03");
          expect(await recurring.process()).toMatchObject({
            ok: true,
            value: [{ scheduledDate: "2027-01-03" }],
          });
          expect(storage.catalog.doc().recurringTemplates[0].nextDue).toBe("2027-01-10");
          expect(await recurring.process()).toEqual({ ok: true, value: [] });
        } finally {
          await storage.close();
        }
      },
    );

    it.each([1, 2])(
      "honors deletions synced during task lookup %i of an active pass",
      async (lookup) => {
        await todu.close();
        const storage = await initBootstrapStorage(tmpDir);
        try {
          const recurring = createRecurringNamespace(storage.catalog, storage.repo);
          const tasks = createTaskNamespace(storage.catalog, storage.repo);
          await tasks.create({ title: "Seed the task list", projectId });
          for (const title of ["First", "Legacy skip", "ID skip"]) {
            await recurring.create({ ...sunday, projectId, title });
          }
          storage.catalog.change((doc) => {
            doc.recurringTemplates[1].nextDue = "2027-01-02";
            delete doc.recurringTemplates[1].calendarNextDue;
          });
          await recurring.process();
          now = new Date("2027-01-03T18:00:00Z");
          const find = storage.repo.find.bind(storage.repo);
          let calls = 0;
          const spy = vi.spyOn(storage.repo, "find").mockImplementation(async (...args) => {
            if (++calls === lookup) {
              storage.catalog.change((doc) => {
                doc.recurringTemplates[1].skippedDates.push("2027-01-02");
                const last = doc.recurringTemplates[2];
                last[`skippedTask:${generateScheduledTaskId(last.id, "2027-01-03")}`] = true;
                if (lookup === 2) doc.recurringTemplates[0].skippedDates.push("2027-01-03");
              });
            }
            return find(...args);
          });
          const processed = await recurring.process();
          spy.mockRestore();
          expect(calls).toBeGreaterThanOrEqual(lookup);
          expect(processed).toMatchObject({
            ok: true,
            value: lookup === 1 ? [{ title: "First" }] : [],
          });
          const all = await tasks.list({ projectId });
          if (!all.ok) throw new Error(JSON.stringify(all.error));
          expect(all.value).toHaveLength(lookup === 1 ? 2 : 1);
        } finally {
          await storage.close();
        }
      },
    );

    it("honors a legacy Saturday deletion synced after the cursor was repaired", async () => {
      await todu.close();
      const storage = await initBootstrapStorage(tmpDir);
      try {
        const recurring = createRecurringNamespace(storage.catalog, storage.repo);
        await recurring.create({ ...sunday, projectId });
        storage.catalog.change((doc) => {
          const old = doc.recurringTemplates[0];
          old.nextDue = "2027-01-02";
          delete old.calendarNextDue;
        });
        expect(await recurring.process()).toEqual({ ok: true, value: [] });
        expect(storage.catalog.doc().recurringTemplates[0].nextDue).toBe("2027-01-03");
        storage.catalog.change((doc) => {
          doc.recurringTemplates[0].skippedDates.push("2027-01-02");
        });
        now = new Date("2027-01-03T18:00:00Z");
        expect(await recurring.process()).toEqual({ ok: true, value: [] });
        expect(storage.catalog.doc().recurringTemplates[0].nextDue).toBe("2027-01-10");
      } finally {
        await storage.close();
      }
    });

    it.each(["2027-01-09", "2027-01-17", null])(
      "keeps a manually generated Sunday deleted after moving its date to %s",
      async (destination) => {
        const created = await todu.recurring.create({ ...sunday, projectId });
        if (!created.ok) throw new Error(JSON.stringify(created.error));
        const early = await todu.recurring.generate(created.value.id, "2027-01-10");
        if (!early.ok) throw new Error(JSON.stringify(early.error));
        expect((await todu.task.update(early.value.id, { scheduledDate: destination })).ok).toBe(
          true,
        );
        expect((await todu.task.delete(early.value.id)).ok).toBe(true);
        now = new Date("2027-01-17T18:00:00Z");
        expect(await todu.recurring.process()).toMatchObject({
          ok: true,
          value: [{ scheduledDate: "2027-01-03" }, { scheduledDate: "2027-01-17" }],
        });
      },
    );

    it("does not treat a new skip for a moved task as a legacy Saturday skip", async () => {
      await todu.close();
      const storage = await initBootstrapStorage(tmpDir);
      try {
        const recurring = createRecurringNamespace(storage.catalog, storage.repo);
        const tasks = createTaskNamespace(storage.catalog, storage.repo);
        await recurring.create({ ...sunday, projectId });
        storage.catalog.change((doc) => {
          const old = doc.recurringTemplates[0];
          old.nextDue = "2027-01-02";
          delete old.calendarNextDue;
        });
        now = new Date("2027-01-03T18:00:00Z");
        const first = await recurring.process();
        if (!first.ok) throw new Error(JSON.stringify(first.error));
        const { id } = first.value[0];
        expect((await tasks.update(id, { scheduledDate: "2027-01-09" })).ok).toBe(true);
        expect((await tasks.delete(id)).ok).toBe(true);
        now = new Date("2027-01-10T18:00:00Z");
        expect(await recurring.process()).toMatchObject({
          ok: true,
          value: [{ scheduledDate: "2027-01-10" }],
        });
      } finally {
        await storage.close();
      }
    });

    it("keeps genuine Saturdays separate after a change to Sunday", async () => {
      now = new Date("2027-01-02T18:00:00Z");
      for (const title of ["Kept Saturday", "Deleted Saturday"]) {
        await todu.recurring.create({
          ...sunday,
          projectId,
          title,
          schedule: "FREQ=WEEKLY;BYDAY=SA",
        });
      }
      const saturday = await todu.recurring.process();
      if (!saturday.ok) throw new Error(JSON.stringify(saturday.error));
      expect(saturday.value).toHaveLength(2);
      expect((await todu.task.delete(saturday.value[1].id)).ok).toBe(true);
      const templates = await todu.recurring.list();
      if (!templates.ok) throw new Error(JSON.stringify(templates.error));
      for (const template of templates.value) {
        expect((await todu.recurring.update(template.id, { schedule: sunday.schedule })).ok).toBe(
          true,
        );
      }
      now = new Date("2027-01-03T18:00:00Z");
      expect(await todu.recurring.process()).toMatchObject({
        ok: true,
        value: [{ scheduledDate: "2027-01-03" }, { scheduledDate: "2027-01-03" }],
      });
    });

    it("recovers a Sydney Sunday hidden by Monday without replaying processed dates", async () => {
      now = new Date("2026-10-22T01:00:00Z");
      await todu.close();
      const storage = await initBootstrapStorage(tmpDir);
      try {
        const recurring = createRecurringNamespace(storage.catalog, storage.repo);
        const input = {
          ...sunday,
          projectId,
          schedule: "FREQ=WEEKLY;BYDAY=SU,MO",
          timezone: "Australia/Sydney",
        };
        await recurring.create(input);
        await recurring.create(input);
        storage.catalog.change((doc) => {
          doc.recurringTemplates[0].nextDue = "2026-10-26";
          doc.recurringTemplates[1].nextDue = "2026-10-26";
          doc.recurringTemplates[1].skippedDates.push("2026-10-25");
        });
        const cursors = () => storage.catalog.doc().recurringTemplates.map((t) => t.nextDue);
        expect(await recurring.process()).toEqual({ ok: true, value: [] });
        expect(cursors()).toEqual(["2026-10-25", "2026-10-26"]);
        now = new Date("2026-10-25T01:00:00Z");
        expect(await recurring.process()).toMatchObject({
          ok: true,
          value: [{ scheduledDate: "2026-10-25" }],
        });
        expect(await recurring.process()).toEqual({ ok: true, value: [] });
        expect(cursors()).toEqual(["2026-10-26", "2026-10-26"]);
        now = new Date("2026-10-26T01:00:00Z");
        await recurring.create(input);
        expect(await recurring.process()).toMatchObject({
          ok: true,
          value: Array.from({ length: 3 }, () => ({ scheduledDate: "2026-10-26" })),
        });
      } finally {
        await storage.close();
      }
    });

    it("does not replay an unscheduled and deleted Sunday after advancing to Monday", async () => {
      now = new Date("2026-10-25T01:00:00Z");
      const created = await todu.recurring.create({
        ...sunday,
        projectId,
        schedule: "FREQ=WEEKLY;BYDAY=SU,MO",
        timezone: "Australia/Sydney",
      });
      if (!created.ok) throw new Error(JSON.stringify(created.error));
      const first = await todu.recurring.process();
      if (!first.ok) throw new Error(JSON.stringify(first.error));
      expect(first.value.map((t) => t.scheduledDate)).toEqual(["2026-10-25"]);
      const { id } = first.value[0];
      expect((await todu.task.update(id, { scheduledDate: null })).ok).toBe(true);
      expect((await todu.task.delete(id)).ok).toBe(true);
      expect(await todu.recurring.process()).toEqual({ ok: true, value: [] });
      expect(await todu.recurring.get(created.value.id)).toMatchObject({
        ok: true,
        value: { nextDue: "2026-10-26", skippedDates: [] },
      });
      expect((await todu.recurring.update(created.value.id, { endDate: "2026-10-25" })).ok).toBe(
        true,
      );
      expect(await todu.recurring.process()).toEqual({ ok: true, value: [] });
    });

    it("records same-day repair even when processing advances back to the legacy date", async () => {
      now = new Date("2026-10-25T01:00:00Z");
      await todu.close();
      const storage = await initBootstrapStorage(tmpDir);
      try {
        const recurring = createRecurringNamespace(storage.catalog, storage.repo);
        const tasks = createTaskNamespace(storage.catalog, storage.repo);
        await recurring.create({
          ...sunday,
          projectId,
          schedule: "FREQ=WEEKLY;BYDAY=SU,MO",
          timezone: "Australia/Sydney",
        });
        storage.catalog.change((doc) => {
          const template = doc.recurringTemplates[0];
          template.nextDue = "2026-10-26";
          delete template.calendarNextDue;
        });
        const first = await recurring.process();
        if (!first.ok) throw new Error(JSON.stringify(first.error));
        expect(first.value.map((task) => task.scheduledDate)).toEqual(["2026-10-25"]);
        expect(storage.catalog.doc().recurringTemplates[0]).toMatchObject({
          nextDue: "2026-10-26",
          calendarNextDue: "2026-10-26",
        });
        const { id } = first.value[0];
        expect((await tasks.update(id, { scheduledDate: null })).ok).toBe(true);
        expect((await tasks.delete(id)).ok).toBe(true);
        expect(await recurring.process()).toEqual({ ok: true, value: [] });
      } finally {
        await storage.close();
      }
    });

    it("does not let an invalid paused rule prevent processing a healthy template", async () => {
      await todu.close();
      const storage = await initBootstrapStorage(tmpDir);
      try {
        const recurring = createRecurringNamespace(storage.catalog, storage.repo);
        await recurring.create({ ...sunday, projectId });
        storage.catalog.change((doc) => {
          const broken = doc.recurringTemplates[0];
          broken.paused = true;
          broken.schedule = "FREQ=DAILY;BYHOUR=bad";
          delete broken.calendarNextDue;
        });
        await recurring.create({ ...sunday, projectId, schedule: "FREQ=DAILY" });
        expect(await recurring.process()).toMatchObject({
          ok: true,
          value: [{ scheduledDate: "2026-12-31" }],
        });
      } finally {
        await storage.close();
      }
    });

    it.each(["accumulate", "rollForward"] as const)(
      "repairs stored Saturdays before %s processing without dropping backlog",
      async (missPolicy) => {
        await todu.close();
        const storage = await initBootstrapStorage(tmpDir);
        try {
          const recurring = createRecurringNamespace(storage.catalog, storage.repo);
          const created = await recurring.create({ ...sunday, projectId, missPolicy });
          if (!created.ok) throw new Error(JSON.stringify(created.error));
          const { id } = created.value;
          const stored = () => storage.catalog.doc().recurringTemplates[0];
          storage.catalog.change((doc) => {
            doc.recurringTemplates[0].nextDue = "2027-01-02";
          });
          expect(await recurring.process()).toEqual({ ok: true, value: [] });
          expect(stored().nextDue).toBe("2027-01-03");

          now = new Date("2027-01-02T18:00:00Z");
          storage.catalog.change((doc) => {
            doc.recurringTemplates[0].nextDue = "2027-01-02";
          });
          expect(await recurring.process()).toEqual({ ok: true, value: [] });
          expect(stored().nextDue).toBe("2027-01-03");

          now = new Date("2027-01-11T18:00:00Z");
          storage.catalog.change((doc) => {
            doc.recurringTemplates[0].nextDue = "2027-01-02";
          });
          const processed = await recurring.process();
          if (!processed.ok) throw new Error(JSON.stringify(processed.error));
          expect(processed.value.map((task) => task.scheduledDate)).toEqual(
            missPolicy === "accumulate" ? ["2027-01-03", "2027-01-10"] : ["2027-01-10"],
          );
          expect(stored().nextDue).toBe("2027-01-17");

          await recurring.pause(id);
          storage.catalog.change((doc) => {
            doc.recurringTemplates[0].nextDue = "2027-01-16";
          });
          now = new Date("2027-01-24T18:00:00Z");
          expect(await recurring.process()).toEqual({ ok: true, value: [] });
          expect(stored()).toMatchObject({ paused: true, nextDue: "2027-01-17" });
          expect(await recurring.resume(id)).toMatchObject({
            ok: true,
            value: { paused: false, nextDue: "2027-01-24" },
          });
        } finally {
          await storage.close();
        }
      },
    );
  });

  describe("processing semantics", () => {
    it("preserves explicit accumulate catch-up behavior when nextDue is behind today", async () => {
      const today = todayInTimezone("UTC");
      const twoDaysAgo = shiftDate(today, -2);
      const yesterday = shiftDate(today, -1);
      const tomorrow = shiftDate(today, 1);

      await todu.close();
      const storage = await initBootstrapStorage(tmpDir);
      const recurring = createRecurringNamespace(storage.catalog, storage.repo);
      const task = createTaskNamespace(storage.catalog, storage.repo);
      const templateId = createRecurringId("rec-legacy-accumulate");

      storage.catalog.change((doc) => {
        doc.recurringTemplates.push({
          id: templateId,
          title: "Backlog daily",
          projectId,
          labels: [],
          priority: "medium",
          schedule: "FREQ=DAILY",
          timezone: "UTC",
          startDate: twoDaysAgo,
          nextDue: twoDaysAgo,
          missPolicy: "accumulate",
          skippedDates: [],
          paused: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      });

      const processResult = await recurring.process();
      expect(processResult.ok).toBe(true);
      if (!processResult.ok) return;

      expect(processResult.value.map((item) => item.scheduledDate)).toEqual([
        twoDaysAgo,
        yesterday,
        today,
      ]);

      const tasks = await task.list({ projectId });
      expect(tasks.ok).toBe(true);
      if (tasks.ok) {
        const scheduledDates = tasks.value
          .map((item) => item.scheduledDate)
          .sort((a, b) => String(a).localeCompare(String(b)));
        expect(scheduledDates).toEqual([twoDaysAgo, yesterday, today]);
      }

      const template = await recurring.get(templateId);
      expect(template.ok).toBe(true);
      if (template.ok) {
        expect(template.value.missPolicy).toBe("accumulate");
        expect(template.value.nextDue).toBe(tomorrow);
      }

      await storage.close();
    });

    it("treats legacy templates without missPolicy as accumulate", async () => {
      const today = todayInTimezone("UTC");
      const twoDaysAgo = shiftDate(today, -2);
      const yesterday = shiftDate(today, -1);
      const tomorrow = shiftDate(today, 1);

      await todu.close();
      const storage = await initBootstrapStorage(tmpDir);
      const recurring = createRecurringNamespace(storage.catalog, storage.repo);
      const task = createTaskNamespace(storage.catalog, storage.repo);
      const templateId = createRecurringId("rec-legacy-no-policy");

      storage.catalog.change((doc) => {
        doc.recurringTemplates.push({
          id: templateId,
          title: "Legacy backlog daily",
          projectId,
          labels: [],
          priority: "medium",
          schedule: "FREQ=DAILY",
          timezone: "UTC",
          startDate: twoDaysAgo,
          nextDue: twoDaysAgo,
          skippedDates: [],
          paused: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      });

      const processResult = await recurring.process();
      expect(processResult.ok).toBe(true);
      if (!processResult.ok) return;

      expect(processResult.value.map((item) => item.scheduledDate)).toEqual([
        twoDaysAgo,
        yesterday,
        today,
      ]);

      const tasks = await task.list({ projectId });
      expect(tasks.ok).toBe(true);
      if (tasks.ok) {
        const scheduledDates = tasks.value
          .map((item) => item.scheduledDate)
          .sort((a, b) => String(a).localeCompare(String(b)));
        expect(scheduledDates).toEqual([twoDaysAgo, yesterday, today]);
      }

      const template = await recurring.get(templateId);
      expect(template.ok).toBe(true);
      if (template.ok) {
        expect(template.value.missPolicy).toBeUndefined();
        expect(template.value.nextDue).toBe(tomorrow);
      }

      await storage.close();
    });

    it("creates only the latest due occurrence for rollForward templates", async () => {
      const today = todayInTimezone("UTC");
      const twoDaysAgo = shiftDate(today, -2);
      const tomorrow = shiftDate(today, 1);

      const createResult = await todu.recurring.create({
        title: "Roll forward daily",
        schedule: "FREQ=DAILY",
        timezone: "UTC",
        startDate: twoDaysAgo,
        projectId,
        missPolicy: "rollForward",
      });
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const processResult = await todu.recurring.process();
      expect(processResult.ok).toBe(true);
      if (!processResult.ok) return;

      expect(processResult.value).toHaveLength(1);
      expect(processResult.value[0].scheduledDate).toBe(today);

      const tasks = await todu.task.list({ projectId });
      expect(tasks.ok).toBe(true);
      if (!tasks.ok) return;
      expect(tasks.value).toHaveLength(1);
      expect(tasks.value[0].scheduledDate).toBe(today);

      const template = await todu.recurring.get(createResult.value.id);
      expect(template.ok).toBe(true);
      if (template.ok) {
        expect(template.value.nextDue).toBe(tomorrow);
      }
    });

    it("keeps rollForward processing idempotent across repeated runs", async () => {
      const today = todayInTimezone("UTC");
      const twoDaysAgo = shiftDate(today, -2);

      const createResult = await todu.recurring.create({
        title: "Idempotent roll forward",
        schedule: "FREQ=DAILY",
        timezone: "UTC",
        startDate: twoDaysAgo,
        projectId,
        missPolicy: "rollForward",
      });
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const firstProcess = await todu.recurring.process();
      const secondProcess = await todu.recurring.process();
      expect(firstProcess.ok).toBe(true);
      expect(secondProcess.ok).toBe(true);
      if (!firstProcess.ok || !secondProcess.ok) return;

      expect(firstProcess.value).toHaveLength(1);
      expect(secondProcess.value).toHaveLength(0);

      const tasks = await todu.task.list({ projectId });
      expect(tasks.ok).toBe(true);
      if (tasks.ok) {
        expect(tasks.value).toHaveLength(1);
        expect(tasks.value[0].scheduledDate).toBe(today);
      }
    });

    it("allows explicit manual generation for earlier rollForward occurrences", async () => {
      const today = todayInTimezone("UTC");
      const twoDaysAgo = shiftDate(today, -2);

      const createResult = await todu.recurring.create({
        title: "Manual roll forward",
        schedule: "FREQ=DAILY",
        timezone: "UTC",
        startDate: twoDaysAgo,
        projectId,
        missPolicy: "rollForward",
      });
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const genResult = await todu.recurring.generate(createResult.value.id, twoDaysAgo);
      expect(genResult.ok).toBe(true);
      if (genResult.ok) {
        expect(genResult.value.scheduledDate).toBe(twoDaysAgo);
      }
    });

    it("does not recreate a deleted rollForward occurrence on the same day", async () => {
      const today = todayInTimezone("UTC");
      const yesterday = shiftDate(today, -1);

      const createResult = await todu.recurring.create({
        title: "Skippable roll forward",
        schedule: "FREQ=DAILY",
        timezone: "UTC",
        startDate: yesterday,
        projectId,
        missPolicy: "rollForward",
      });
      expect(createResult.ok).toBe(true);
      if (!createResult.ok) return;

      const firstProcess = await todu.recurring.process();
      expect(firstProcess.ok).toBe(true);
      if (!firstProcess.ok) return;
      expect(firstProcess.value).toHaveLength(1);

      const deleteResult = await todu.task.delete(firstProcess.value[0].id);
      expect(deleteResult.ok).toBe(true);

      const secondProcess = await todu.recurring.process();
      expect(secondProcess.ok).toBe(true);
      if (!secondProcess.ok) return;
      expect(secondProcess.value).toHaveLength(0);

      const tasks = await todu.task.list({ projectId });
      expect(tasks.ok).toBe(true);
      if (tasks.ok) {
        expect(tasks.value).toHaveLength(0);
      }

      const template = await todu.recurring.get(createResult.value.id);
      expect(template.ok).toBe(true);
      if (template.ok) {
        expect(template.value.skippedDates).toContain(today);
      }
    });
  });

  describe("upcoming", () => {
    it("returns projected occurrences without creating tasks", async () => {
      await todu.recurring.create({
        title: "Daily",
        schedule: "FREQ=DAILY",
        timezone: "UTC",
        startDate: "2026-01-01",
        projectId,
      });

      const result = await todu.recurring.upcoming({ days: 7 });
      expect(result.ok).toBe(true);
      if (!result.ok) return;

      // Should have ~7 occurrences
      expect(result.value.length).toBeGreaterThanOrEqual(7);
      expect(result.value[0].title).toBe("Daily");
      expect(result.value[0].projectId).toBe(projectId);

      // Verify no tasks were created (except any from processTemplates on init)
      const tasks = await todu.task.list({ projectId });
      expect(tasks.ok).toBe(true);
    });

    it("filters by template ID", async () => {
      const create1 = await todu.recurring.create({
        title: "Template A",
        schedule: "FREQ=DAILY",
        timezone: "UTC",
        startDate: "2026-01-01",
        projectId,
      });
      await todu.recurring.create({
        title: "Template B",
        schedule: "FREQ=DAILY",
        timezone: "UTC",
        startDate: "2026-01-01",
        projectId,
      });

      expect(create1.ok).toBe(true);
      if (!create1.ok) return;

      const result = await todu.recurring.upcoming({ templateId: create1.value.id, days: 3 });
      expect(result.ok).toBe(true);
      if (result.ok) {
        for (const occ of result.value) {
          expect(occ.title).toBe("Template A");
        }
      }
    });
  });
});

function shiftDate(dateStr: string, days: number): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
