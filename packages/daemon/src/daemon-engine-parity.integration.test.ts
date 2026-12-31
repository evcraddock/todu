import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { DEFAULT_LIFE_CATEGORIES } from "@todu/core";
import { createTodu, type Todu } from "@todu/engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDaemonRuntime, type DaemonRuntime } from "./runtime.js";

describe("daemon vs engine parity", () => {
  let engineDir: string;
  let daemonDir: string;
  let engine: Todu | null = null;
  let runtime: DaemonRuntime | null = null;

  beforeEach(async () => {
    engineDir = fs.mkdtempSync(path.join(os.tmpdir(), "todu-engine-parity-"));
    daemonDir = fs.mkdtempSync(path.join(os.tmpdir(), "todu-daemon-parity-"));

    engine = await createTodu({ storagePath: engineDir });
    runtime = createDaemonRuntime({ storagePath: daemonDir });
    await runtime.start();
  });

  afterEach(async () => {
    if (runtime) {
      await runtime.stop();
      runtime = null;
    }

    if (engine) {
      await engine.close();
      engine = null;
    }

    fs.rmSync(engineDir, { recursive: true, force: true });
    fs.rmSync(daemonDir, { recursive: true, force: true });
  });

  it("reopens isolated quarterly plans after restarting the daemon", async () => {
    if (!runtime) throw new Error("Missing daemon runtime");
    const get = (period: string) =>
      sendRequest(runtime!.config().socketPath, {
        id: `get-${period}`,
        method: "planning.getQuarter",
        params: { period },
      });
    const save = (period: string, input: unknown) =>
      sendRequest(runtime!.config().socketPath, {
        id: `save-${period}`,
        method: "planning.saveQuarter",
        params: { period, input },
      });
    const first = {
      focusProjects: [{ id: "demo-project", name: "Demo Project" }],
      goals: [
        {
          id: "demo-project",
          name: "Demo Project",
          outcome: "**Ship a draft**\n\n- Check the mobile layout\n- Share the draft",
          success: "Two **reader replies**",
        },
      ],
    };
    const second = {
      lifeCategories: [{ id: "music", name: "Creative life" }],
      focusProjects: [],
      goals: [
        { id: "music", name: "Music", outcome: "Record a demo", success: "One full rough take" },
      ],
    };
    expect((await get("2026-Q4")).result).toBeNull();
    expect((await save("2026-Q4", first)).result).toBeNull();
    expect((await save("2027-Q1", second)).result).toBeNull();
    expect(
      (await save("2026-Q4", { focusProjects: [], goals: [{ outcome: "missing fields" }] })).error,
    ).toBeTruthy();
    await runtime.stop();
    runtime = createDaemonRuntime({ storagePath: daemonDir });
    await runtime.start();
    expect((await get("2026-Q4")).result).toEqual(first);
    expect((await get("2027-Q1")).result).toEqual(second);
    expect((await get("2027-Q2")).result).toBeNull();
  });

  it("fixes category membership on the first quarter save but permits reordering and goal edits", async () => {
    if (!runtime) throw new Error("Missing daemon runtime");
    const period = "2031-Q1";
    const save = (input: unknown) =>
      sendRequest(runtime!.config().socketPath, {
        id: "edit-quarter",
        method: "planning.saveQuarter",
        params: { period, input },
      });
    const music = { id: "music", name: "Music" };
    const work = { id: "work", name: "Work" };
    const family = { id: "family", name: "Family" };
    const plan = { focusProjects: [], goals: [], lifeCategories: [music, work] };
    expect((await save(plan)).error).toBeUndefined();
    const edited = {
      ...plan,
      lifeCategories: [work, music],
      goals: [{ ...music, outcome: "Record a demo", success: "Publish the recording" }],
    };
    expect((await save(edited)).error).toBeUndefined();
    for (const lifeCategories of [undefined, [music], [work, family], [music, work, family]]) {
      expect((await save({ ...edited, lifeCategories })).error?.code).toBe("VALIDATION_ERROR");
    }
    const saved = await sendRequest(runtime.config().socketPath, {
      id: "get-quarter",
      method: "planning.getQuarter",
      params: { period },
    });
    expect(saved.result).toEqual(edited);
  });

  it("keeps the effective categories of a legacy quarter when upgrading its plan", async () => {
    if (!engine) throw new Error("Missing engine");
    const period = "2031-Q1";
    const project = { id: "demo", name: "Demo" };
    const category = { id: "travel", name: "Travel" };
    const legacy = {
      focusProjects: [project],
      goals: [project, category].map((area) => ({ ...area, outcome: "Test", success: "" })),
    };
    expect((await engine.planning.saveQuarter(period, legacy)).ok).toBe(true);
    expect((await engine.planning.saveQuarter(period, { ...legacy, goals: [] })).ok).toBe(false);
    expect(
      (await engine.planning.saveQuarter(period, { ...legacy, lifeCategories: [category] })).ok,
    ).toBe(false);
    const snapshot = { ...legacy, lifeCategories: [...DEFAULT_LIFE_CATEGORIES, category] };
    expect((await engine.planning.saveQuarter(period, snapshot)).ok).toBe(true);
  });

  it("persists the original review separately from the current and next quarter plans", async () => {
    if (!runtime) throw new Error("Missing daemon runtime");
    const call = (method: string, params: Record<string, unknown>) =>
      sendRequest(runtime!.config().socketPath, {
        id: "review-persistence",
        method,
        params,
      });
    const period = "2026-Q4";
    const next = "2027-Q1";
    const review = {
      impression: "**A useful quarter**",
      sections: [
        {
          id: "music",
          name: "Music",
          wentWell: "- Finished a demo",
          couldImprove: "- Protect a practice slot",
        },
      ],
    };
    const plan = { focusProjects: [], goals: [] };
    expect((await call("planning.saveQuarter", { period, input: plan })).result).toBeNull();
    expect((await call("planning.saveQuarter", { period: next, input: plan })).result).toBeNull();
    expect((await call("planning.saveQuarterReview", { period, input: review })).result).toBeNull();
    expect(
      (
        await call("planning.saveQuarterReview", {
          period,
          input: { impression: "bad", sections: [{ id: "music" }] },
        })
      ).error,
    ).toBeTruthy();
    await runtime.stop();
    runtime = createDaemonRuntime({ storagePath: daemonDir });
    await runtime.start();
    expect((await call("planning.getQuarterReview", { period })).result).toEqual(review);
    expect((await call("planning.getQuarterReview", { period: next })).result).toBeNull();
    expect((await call("planning.getQuarter", { period })).result).toEqual(plan);
    expect((await call("planning.getQuarter", { period: next })).result).toEqual(plan);
  });

  it("locks an ended quarter only after its finished review is persisted, including after restart", async () => {
    const call = (method: string, params: Record<string, unknown>) =>
      sendRequest(runtime!.config().socketPath, { id: method, method, params });
    const now = new Date();
    const current = `${now.getFullYear()}-Q${Math.floor(now.getMonth() / 3) + 1}`;
    const plan = { focusProjects: [], goals: [] };
    const edited = { focusProjects: [{ id: "test", name: "Test project" }], goals: [] };
    const review = { impression: "Test review", sections: [] };
    const finished = {
      ...review,
      analysis: {
        markdown: "Finished review",
        promptVersion: "test-v1",
        modelId: "test",
        generatedAt: "2026-12-22T12:00:00Z",
      },
    };
    const past = "2000-Q1";
    for (const period of [past, current]) {
      expect((await call("planning.saveQuarter", { period, input: plan })).error).toBeUndefined();
      expect((await call("planning.saveQuarter", { period, input: edited })).error).toBeUndefined();
      expect(
        (await call("planning.saveQuarterReview", { period, input: review })).error,
      ).toBeUndefined();
    }
    expect(
      (await call("planning.saveQuarter", { period: past, input: plan })).error,
    ).toBeUndefined();
    await runtime.stop();
    runtime = createDaemonRuntime({ storagePath: daemonDir });
    await runtime.start();
    expect((await call("planning.getQuarterReview", { period: past })).result).toEqual(review);
    expect(
      (await call("planning.saveQuarter", { period: past, input: edited })).error,
    ).toBeUndefined();
    for (const period of [past, current]) {
      expect(
        (await call("planning.saveQuarterReview", { period, input: finished })).error,
      ).toBeUndefined();
    }
    await runtime.stop();
    runtime = createDaemonRuntime({ storagePath: daemonDir });
    await runtime.start();
    expect((await call("planning.getQuarterReview", { period: past })).result).toEqual(finished);
    const blocked = await call("planning.saveQuarter", { period: past, input: plan });
    expect(blocked.error).toBeTruthy();
    expect((await call("planning.getQuarter", { period: past })).result).toEqual(edited);
    expect(
      (await call("planning.saveQuarter", { period: current, input: plan })).error,
    ).toBeUndefined();
  });

  it("persists weekly category intentions and rejects malformed replacements", async () => {
    if (!runtime) throw new Error("Missing daemon runtime");
    const period = "2026-12-27";
    const call = (method: string, input?: unknown) =>
      sendRequest(runtime!.config().socketPath, { id: method, method, params: { period, input } });
    const plan = {
      minimum: "See friends",
      focusProjects: [],
      taskIds: [],
      lifeCategories: [
        { id: "friends", name: "Community", intent: "Meet for lunch." },
        { id: "rest", name: "Rest", intent: "" },
      ],
    };
    const save = "planning.saveWeekPlanWithCategories";
    expect((await call(save, plan)).result).toBeNull();
    await runtime.stop();
    runtime = createDaemonRuntime({ storagePath: daemonDir });
    await runtime.start();
    expect((await call("planning.getWeekPlan")).result).toEqual(plan);
    const [first] = plan.lifeCategories;
    for (const lifeCategories of [
      null,
      [first, first],
      [{ ...first, intent: false }],
      [{ ...first, intent: "x".repeat(8001) }],
    ]) {
      expect((await call(save, { ...plan, lifeCategories })).error).toBeTruthy();
    }
    expect((await call("planning.getWeekPlan")).result).toEqual(plan);
  });

  it("saves weekly intentions retained across multiple changes of all 24 categories", async () => {
    const period = "2026-12-27";
    const call = (method: string, input?: unknown) =>
      sendRequest(runtime!.config().socketPath, { id: method, method, params: { period, input } });
    const plan = {
      minimum: "Keep the original commitments",
      focusProjects: [],
      taskIds: [],
      lifeCategories: Array.from({ length: 72 }, (_, index) => ({
        id: `area-${index}`,
        name: `Area ${index % 24}`,
        intent: index < 24 ? "" : `Remember intention ${index}`,
      })),
    };
    expect((await call("planning.saveWeekPlanWithCategories", plan)).result).toBeNull();
    expect((await call("planning.getWeekPlan")).result).toEqual(plan);
  });

  it("uses current schedules and estimates weekly outcomes from status and last edit time", async () => {
    const call = async (method: string, params: Record<string, unknown>) => {
      const reply = await sendRequest(runtime!.config().socketPath, { id: method, method, params });
      expect(reply.error).toBeUndefined();
      return reply.result as Record<string, unknown>;
    };
    const project = await call("project.create", { input: { name: "Weekly evidence" } });
    const plan = {
      minimum: "Send the report",
      focusProjects: [{ id: project.id, name: "Weekly evidence", intent: "Publish the test page" }],
      taskIds: [],
    };
    await call("planning.saveWeekPlan", { period: "2026-12-13", input: plan });
    expect(await call("planning.getWeekPlan", { period: "2026-12-13" })).toEqual(plan);

    const seed = async (title: string, scheduledDate?: string) =>
      call("task.create", {
        input: {
          title,
          projectId: project.id,
          createdAt: "2026-12-12T17:00:00Z",
          scheduledDate,
        },
      });
    const completed = await seed("Completed that week", "2026-12-13");
    await call("task.update", {
      id: completed.id,
      input: { status: "done", updatedAt: "2026-12-18T18:00:00Z" },
    });
    await call("task.update", {
      id: completed.id,
      input: { title: "Edited later", updatedAt: "2026-12-21T18:00:00Z" },
    });
    const atStart = await seed("Completed at local midnight");
    await call("task.update", {
      id: atStart.id,
      input: { status: "done", updatedAt: "2026-12-13T06:00:00Z" },
    });
    const canceled = await seed("Canceled that week");
    await call("task.update", {
      id: canceled.id,
      input: { status: "canceled", updatedAt: "2026-12-20T04:00:00Z" },
    });
    const moved = await seed("Scheduled then moved out", "2026-12-19");
    await call("task.update", {
      id: moved.id,
      input: { scheduledDate: "2026-12-21", updatedAt: "2026-12-20T09:00:00Z" },
    });
    const next = await seed("Completed in next week");
    await call("task.update", {
      id: next.id,
      input: { status: "done", updatedAt: "2026-12-20T06:00:00Z" },
    });
    await call("note.create", {
      input: { content: "Weekly journal", journal: true, createdAt: "2026-12-19T15:00:00Z" },
    });
    const evidence = await call("planning.getWeekEvidence", {
      period: "2026-12-13",
      timezone: "America/Chicago",
    });
    expect(evidence.completedTasks).toEqual([
      expect.objectContaining({ source: atStart.id, completedAt: "2026-12-13T06:00:00.000Z" }),
    ]);
    expect(evidence.canceledTasks).toEqual([
      expect.objectContaining({ source: canceled.id, canceledAt: "2026-12-20T04:00:00.000Z" }),
    ]);
    expect(evidence.scheduledTasks).toEqual([
      expect.objectContaining({
        source: completed.id,
        scheduledDate: "2026-12-13",
        currentStatus: "done",
        title: "Edited later",
      }),
    ]);
    expect(evidence.evidenceLimits).toContainEqual(expect.stringContaining("estimates"));
    expect(evidence.journal).toEqual([expect.objectContaining({ content: "Weekly journal" })]);
    expect(evidence.habits).toEqual([]);

    const period = "2026-12-13";
    const legacy = {
      overview: "A first review",
      journal: "",
      projects: [],
      categories: [],
      modelId: "test",
      generatedAt: "2026-12-20T10:00:00.000Z",
    };
    await call("planning.saveWeekReview", { period, input: legacy });
    expect(await call("planning.getWeekReview", { period })).toEqual(legacy);
    const report = { ...legacy, focusAlignment: "Met the minimum.", lookingAhead: "Follow up." };
    await call("planning.saveWeekReview", { period, input: report });
    expect(await call("planning.getWeekReview", { period })).toEqual(report);
    const invalid = await sendRequest(runtime!.config().socketPath, {
      id: "invalid-review",
      method: "planning.saveWeekReview",
      params: { period, input: { ...report, lookingAhead: 42 } },
    });
    expect(invalid.error).toBeDefined();
    expect(await call("planning.getWeekReview", { period })).toEqual(report);
  });

  it("moves estimated completions between quarters on later edits and honors backdating", async () => {
    const call = async (method: string, params: Record<string, unknown>) => {
      const reply = await sendRequest(runtime!.config().socketPath, { id: method, method, params });
      expect(reply.error).toBeUndefined();
      return reply.result as Record<string, unknown>;
    };
    const project = await call("project.create", { input: { name: "Quarter evidence test" } });
    const a = await call("task.create", {
      input: {
        title: "Q4 completion",
        description: "Put a draft in front of three readers.",
        projectId: project.id,
        createdAt: "2026-10-01T14:00:00Z",
      },
    });
    await call("task.update", {
      id: a.id,
      input: { status: "done", updatedAt: "2026-11-03T14:00:00Z" },
    });
    await call("task.update", {
      id: a.id,
      input: { title: "Edited in January", updatedAt: "2027-01-03T14:00:00Z" },
    });
    const b = await call("task.create", {
      input: {
        title: "Still open",
        projectId: project.id,
        createdAt: "2026-09-01T14:00:00Z",
      },
    });
    await call("note.create", {
      input: {
        content: "Q4 comment on an open task",
        entityType: "task",
        entityId: b.id,
        createdAt: "2026-11-01T18:00:00Z",
      },
    });
    await call("note.create", {
      input: {
        content: "January comment out of range",
        entityType: "task",
        entityId: a.id,
        createdAt: "2027-01-01T06:00:00Z",
      },
    });
    await call("note.create", {
      input: {
        content: "Q4 standalone journal",
        createdAt: "2027-01-01T05:59:00Z",
      },
    });
    const quarter = (period: string) =>
      call("planning.getQuarterEvidence", {
        period,
        timezone: "America/Chicago",
      });
    expect((await quarter("2026-Q4")).completedTasks).toEqual([]);
    expect((await quarter("2027-Q1")).completedTasks).toEqual([
      expect.objectContaining({ source: a.id, completedAt: "2027-01-03T14:00:00.000Z" }),
    ]);
    await call("task.update", { id: a.id, input: { updatedAt: "2026-11-03T14:00:00Z" } });
    const result = await quarter("2026-Q4");
    expect(result.counts).toEqual({ completedTasks: 1, completedRecurringOccurrences: 0 });
    expect(result.completedTasks).toEqual([
      expect.objectContaining({
        source: a.id,
        title: "Edited in January",
        description: "Put a draft in front of three readers.",
        completedAt: "2026-11-03T14:00:00.000Z",
      }),
    ]);
    expect(result.taskComments).toEqual([
      expect.objectContaining({ taskId: b.id, content: "Q4 comment on an open task" }),
    ]);
    expect(result.journal).toEqual([expect.objectContaining({ content: "Q4 standalone journal" })]);
  });

  it("matches project CRUD semantics for representative flow", async () => {
    if (!engine || !runtime) {
      throw new Error("Expected test harness to initialize engine and daemon runtime");
    }

    const engineCreate = await engine.project.create({
      name: "Parity Project",
      description: "parity-desc",
      priority: "high",
    });
    expect(engineCreate.ok).toBe(true);
    if (!engineCreate.ok) {
      throw new Error("Expected engine project.create to succeed");
    }

    const rpcCreate = await sendRequest(runtime.config().socketPath, {
      id: "project-create-parity",
      method: "project.create",
      params: {
        input: {
          name: "Parity Project",
          description: "parity-desc",
          priority: "high",
        },
      },
    });

    expect(rpcCreate.result).toEqual(
      expect.objectContaining({
        name: engineCreate.value.name,
        description: engineCreate.value.description,
        priority: engineCreate.value.priority,
        status: engineCreate.value.status,
      }),
    );
    expect(rpcCreate.result).not.toHaveProperty("syncStrategy");
    expect(rpcCreate.result).not.toHaveProperty("systemId");
    expect(rpcCreate.result).not.toHaveProperty("externalId");

    const engineList = await engine.project.list();
    expect(engineList.ok).toBe(true);
    if (!engineList.ok) {
      throw new Error("Expected engine project.list to succeed");
    }

    const rpcList = await sendRequest(runtime.config().socketPath, {
      id: "project-list-parity",
      method: "project.list",
      params: {},
    });

    expect(Array.isArray(rpcList.result)).toBe(true);
    expect((rpcList.result as unknown[]).length).toBe(engineList.value.length);
    expect(rpcList.result).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: engineCreate.value.name,
          priority: engineCreate.value.priority,
        }),
      ]),
    );
  });

  it("matches task CRUD/query semantics for representative flow", async () => {
    if (!engine || !runtime) {
      throw new Error("Expected test harness to initialize engine and daemon runtime");
    }

    const engineProject = await engine.project.create({ name: "Engine Tasks" });
    expect(engineProject.ok).toBe(true);
    if (!engineProject.ok) {
      throw new Error("Expected engine project create to succeed");
    }

    const rpcProject = await sendRequest(runtime.config().socketPath, {
      id: "rpc-project-for-task",
      method: "project.create",
      params: {
        input: {
          name: "Daemon Tasks",
        },
      },
    });

    const rpcProjectId = (rpcProject.result as { id: string }).id;

    const engineTaskCreate = await engine.task.create({
      title: "Parity task",
      projectId: engineProject.value.id,
      labels: ["parity"],
      priority: "high",
    });
    expect(engineTaskCreate.ok).toBe(true);
    if (!engineTaskCreate.ok) {
      throw new Error("Expected engine task create to succeed");
    }

    const rpcTaskCreate = await sendRequest(runtime.config().socketPath, {
      id: "task-create-parity",
      method: "task.create",
      params: {
        input: {
          title: "Parity task",
          projectId: rpcProjectId,
          labels: ["parity"],
          priority: "high",
        },
      },
    });

    const rpcTask = rpcTaskCreate.result as { id: string; title: string; status: string };

    expect(rpcTask).toEqual(
      expect.objectContaining({
        title: engineTaskCreate.value.title,
        status: engineTaskCreate.value.status,
        priority: engineTaskCreate.value.priority,
      }),
    );

    const engineUpdate = await engine.task.update(engineTaskCreate.value.id, {
      status: "inprogress",
    });
    expect(engineUpdate.ok).toBe(true);
    if (!engineUpdate.ok) {
      throw new Error("Expected engine task update to succeed");
    }

    const rpcUpdate = await sendRequest(runtime.config().socketPath, {
      id: "task-update-parity",
      method: "task.update",
      params: {
        id: rpcTask.id,
        input: {
          status: "inprogress",
        },
      },
    });

    expect(rpcUpdate.result).toEqual(
      expect.objectContaining({
        status: engineUpdate.value.status,
      }),
    );

    const engineSearch = await engine.task.search("parity");
    expect(engineSearch.ok).toBe(true);
    if (!engineSearch.ok) {
      throw new Error("Expected engine task.search to succeed");
    }

    const rpcSearch = await sendRequest(runtime.config().socketPath, {
      id: "task-search-parity",
      method: "task.search",
      params: {
        query: "parity",
      },
    });

    expect(Array.isArray(rpcSearch.result)).toBe(true);
    expect((rpcSearch.result as unknown[]).length).toBe(engineSearch.value.length);
  });

  it("matches integration CRUD and status semantics for representative flow", async () => {
    if (!engine || !runtime) {
      throw new Error("Expected test harness to initialize engine and daemon runtime");
    }

    const engineProject = await engine.project.create({ name: "Engine Integration Project" });
    expect(engineProject.ok).toBe(true);
    if (!engineProject.ok) {
      throw new Error("Expected engine integration project create to succeed");
    }

    const rpcProject = await sendRequest(runtime.config().socketPath, {
      id: "rpc-project-for-integration",
      method: "project.create",
      params: {
        input: {
          name: "Daemon Integration Project",
        },
      },
    });

    const rpcProjectId = (rpcProject.result as { id: string }).id;

    const engineCreate = await engine.integration.create({
      provider: "github",
      projectId: engineProject.value.id,
      targetKind: "repository",
      targetRef: "owner/repo",
    });
    expect(engineCreate.ok).toBe(true);
    if (!engineCreate.ok) {
      throw new Error("Expected engine integration create to succeed");
    }

    const rpcCreate = await sendRequest(runtime.config().socketPath, {
      id: "integration-create-parity",
      method: "integration.create",
      params: {
        input: {
          provider: "github",
          projectId: rpcProjectId,
          targetKind: "repository",
          targetRef: "owner/repo",
        },
      },
    });

    const rpcBinding = rpcCreate.result as {
      id: string;
      provider: string;
      targetKind: string;
      targetRef: string;
      strategy: string;
      enabled: boolean;
    };

    expect(rpcBinding).toEqual(
      expect.objectContaining({
        provider: engineCreate.value.provider,
        targetKind: engineCreate.value.targetKind,
        targetRef: engineCreate.value.targetRef,
        strategy: engineCreate.value.strategy,
        enabled: engineCreate.value.enabled,
      }),
    );

    const engineList = await engine.integration.list({ provider: "github" });
    expect(engineList.ok).toBe(true);
    if (!engineList.ok) {
      throw new Error("Expected engine integration list to succeed");
    }

    const rpcList = await sendRequest(runtime.config().socketPath, {
      id: "integration-list-parity",
      method: "integration.list",
      params: {
        filter: {
          provider: "github",
        },
      },
    });

    expect(Array.isArray(rpcList.result)).toBe(true);
    expect((rpcList.result as unknown[]).length).toBe(engineList.value.length);

    const engineStatus = await engine.integration.getStatus(engineCreate.value.id);
    expect(engineStatus.ok).toBe(true);
    if (!engineStatus.ok) {
      throw new Error("Expected engine integration status to succeed");
    }

    const rpcStatus = await sendRequest(runtime.config().socketPath, {
      id: "integration-status-parity",
      method: "integration.status",
      params: {
        id: rpcBinding.id,
      },
    });

    expect(rpcStatus.result).toEqual(
      expect.objectContaining({
        state: engineStatus.value.state,
        authorityId: engineStatus.value.authorityId,
        lastAttemptedSyncAt: engineStatus.value.lastAttemptedSyncAt,
        lastSuccessfulSyncAt: engineStatus.value.lastSuccessfulSyncAt,
        lastErrorSummary: engineStatus.value.lastErrorSummary,
      }),
    );

    const engineUpdate = await engine.integration.update(engineCreate.value.id, {
      targetRef: "owner/updated-repo",
      strategy: "pull",
      enabled: false,
    });
    expect(engineUpdate.ok).toBe(true);
    if (!engineUpdate.ok) {
      throw new Error("Expected engine integration update to succeed");
    }

    const rpcUpdate = await sendRequest(runtime.config().socketPath, {
      id: "integration-update-parity",
      method: "integration.update",
      params: {
        id: rpcBinding.id,
        input: {
          targetRef: "owner/updated-repo",
          strategy: "pull",
          enabled: false,
        },
      },
    });

    expect(rpcUpdate.result).toEqual(
      expect.objectContaining({
        targetRef: engineUpdate.value.targetRef,
        strategy: engineUpdate.value.strategy,
        enabled: engineUpdate.value.enabled,
      }),
    );

    const engineDelete = await engine.integration.delete(engineCreate.value.id);
    expect(engineDelete.ok).toBe(true);
    if (!engineDelete.ok) {
      throw new Error("Expected engine integration delete to succeed");
    }

    const rpcDelete = await sendRequest(runtime.config().socketPath, {
      id: "integration-delete-parity",
      method: "integration.delete",
      params: {
        id: rpcBinding.id,
      },
    });

    expect(rpcDelete).toEqual({
      id: "integration-delete-parity",
      result: null,
    });
  });

  it("matches sync status semantics for representative flow", async () => {
    if (!engine || !runtime) {
      throw new Error("Expected test harness to initialize engine and daemon runtime");
    }

    const engineStatus = engine.sync.status();
    const rpcStatus = await sendRequest(runtime.config().socketPath, {
      id: "sync-status-parity",
      method: "sync.status",
      params: {},
    });

    // Only activated daemon engines own automatic endpoint publication.
    expect(engineStatus.listener.publication).toBeUndefined();
    expect(rpcStatus.result).toEqual({
      ...engineStatus,
      listener: { ...engineStatus.listener, publication: { state: "unavailable" } },
    });

    await engine.sync.start();
    await engine.sync.stop();

    const rpcStart = await sendRequest(runtime.config().socketPath, {
      id: "sync-start-parity",
      method: "sync.start",
      params: {},
    });
    expect(rpcStart).toEqual({
      id: "sync-start-parity",
      result: null,
    });

    const rpcStop = await sendRequest(runtime.config().socketPath, {
      id: "sync-stop-parity",
      method: "sync.stop",
      params: {},
    });
    expect(rpcStop).toEqual({
      id: "sync-stop-parity",
      result: null,
    });
  });
});

function sendRequest(
  socketPath: string,
  request: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const client = net.createConnection(socketPath);

    let buffer = "";

    client.setEncoding("utf8");

    client.once("error", reject);

    client.once("connect", () => {
      client.write(`${JSON.stringify(request)}\n`);
    });

    client.on("data", (chunk: string) => {
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      if (lines.length === 0) {
        return;
      }

      const first = lines[0];
      if (!first) {
        return;
      }

      try {
        resolve(JSON.parse(first) as Record<string, unknown>);
        client.end();
      } catch (error) {
        reject(error);
      }
    });
  });
}
