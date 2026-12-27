import { describe, expect, it, vi } from "vitest";
import { createDaemonToduClient } from "./daemon-todu-client.js";

describe("createDaemonToduClient", () => {
  it.each([
    ["getWeekEvidence", "2026-12-20"],
    ["getQuarterEvidence", "2026-Q4"],
  ] as const)(
    "allows a cold %s read and recovers from a shorter daemon deadline",
    async (method, period) => {
      const request = vi
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          error: { code: "TIMEOUT", details: { timeoutMs: 30_000 } },
        })
        .mockResolvedValueOnce({ ok: true, value: { completedTasks: [] } });
      const client = createDaemonToduClient({ request });
      expect(await client.planning[method](period, "UTC")).toEqual({
        ok: true,
        value: { completedTasks: [] },
      });
      const args = [`planning.${method}`, { period, timezone: "UTC" }, { timeoutMs: 60_000 }];
      expect(request.mock.calls).toEqual([args, args]);
    },
  );

  it("bounds evidence retries and never repeats a save or a full desktop timeout", async () => {
    const timeout = (timeoutMs: number) => ({
      ok: false,
      error: { code: "TIMEOUT", message: "Deadline expired", details: { timeoutMs } },
    });
    const request = vi
      .fn()
      .mockResolvedValueOnce(timeout(60_000))
      .mockResolvedValue(timeout(30_000));
    const { planning } = createDaemonToduClient({ request });
    expect((await planning.getWeekEvidence("2026-12-20", "UTC")).ok).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
    expect((await planning.getWeekEvidence("2026-12-20", "UTC")).ok).toBe(false);
    expect(request).toHaveBeenCalledTimes(3);
    expect((await planning.saveWeekReview("2026-12-20", {})).ok).toBe(false);
    expect(request).toHaveBeenCalledTimes(4);
    expect(request).toHaveBeenLastCalledWith("planning.saveWeekReview", {
      period: "2026-12-20",
      input: {},
    });
  });

  it("routes actor methods to daemon RPC and preserves Result shape", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        value: [{ id: "actor-user", displayName: "user" }],
      })
      .mockResolvedValueOnce({
        ok: true,
        value: { id: "actor-reviewer", displayName: "Reviewer" },
      });

    const client = createDaemonToduClient({ request });

    const listResult = await client.actor.list();
    const createResult = await client.actor.create({
      id: "actor-reviewer",
      displayName: "Reviewer",
    });

    expect(request).toHaveBeenNthCalledWith(1, "actor.list", {});
    expect(request).toHaveBeenNthCalledWith(2, "actor.create", {
      input: {
        id: "actor-reviewer",
        displayName: "Reviewer",
      },
    });
    expect(listResult).toEqual({
      ok: true,
      value: [{ id: "actor-user", displayName: "user" }],
    });
    expect(createResult).toEqual({
      ok: true,
      value: { id: "actor-reviewer", displayName: "Reviewer" },
    });
  });

  it("routes task.list to daemon RPC and preserves Result shape", async () => {
    const request = vi.fn().mockResolvedValue({
      ok: true,
      value: [{ id: "task-1", title: "Demo", status: "active" }],
    });

    const client = createDaemonToduClient({ request });

    const result = await client.task.list({ status: ["active"] }, { field: "title" });

    expect(request).toHaveBeenCalledWith("task.list", {
      filter: { status: ["active"] },
      sort: { field: "title" },
    });
    expect(result).toEqual({
      ok: true,
      value: [{ id: "task-1", title: "Demo", status: "active" }],
    });
  });

  it("routes approval methods to daemon RPC and preserves Result shape", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        value: [{ kind: "taskDescription", taskId: "task-1", contentPreview: "Imported task" }],
      })
      .mockResolvedValueOnce({
        ok: true,
        value: { kind: "taskDescription", taskId: "task-1", contentPreview: "Imported task" },
      })
      .mockResolvedValueOnce({
        ok: true,
        value: { kind: "noteContent", noteId: "note-1", contentPreview: "Imported note" },
      });

    const client = createDaemonToduClient({ request });

    const listResult = await client.approval.list();
    const taskResult = await client.approval.approveTaskDescription("task-1");
    const noteResult = await client.approval.approveNoteContent("note-1");

    expect(request).toHaveBeenNthCalledWith(1, "approval.list", { filter: undefined });
    expect(request).toHaveBeenNthCalledWith(2, "approval.approveTaskDescription", {
      taskId: "task-1",
    });
    expect(request).toHaveBeenNthCalledWith(3, "approval.approveNoteContent", {
      noteId: "note-1",
    });
    expect(listResult).toEqual({
      ok: true,
      value: [{ kind: "taskDescription", taskId: "task-1", contentPreview: "Imported task" }],
    });
    expect(taskResult).toEqual({
      ok: true,
      value: { kind: "taskDescription", taskId: "task-1", contentPreview: "Imported task" },
    });
    expect(noteResult).toEqual({
      ok: true,
      value: { kind: "noteContent", noteId: "note-1", contentPreview: "Imported note" },
    });
  });

  it("routes note.get to daemon RPC and preserves Result shape", async () => {
    const request = vi.fn().mockResolvedValue({
      ok: true,
      value: { id: "note-1", content: "Captured", tags: [], createdAt: "2026-04-23T00:00:00Z" },
    });

    const client = createDaemonToduClient({ request });

    const result = await client.note.get("note-1");

    expect(request).toHaveBeenCalledWith("note.get", { id: "note-1" });
    expect(result).toEqual({
      ok: true,
      value: { id: "note-1", content: "Captured", tags: [], createdAt: "2026-04-23T00:00:00Z" },
    });
  });

  it("maps daemon NOT_FOUND errors to not-found ToduError", async () => {
    const request = vi.fn().mockResolvedValue({
      ok: false,
      error: {
        code: "NOT_FOUND",
        message: "task not found: task-9",
        details: {
          entity: "task",
          id: "task-9",
        },
      },
    });

    const client = createDaemonToduClient({ request });

    const result = await client.task.get("task-9");

    expect(result).toEqual({
      ok: false,
      error: {
        type: "not-found",
        entity: "task",
        id: "task-9",
      },
    });
  });

  it("maps daemon transport errors to storage ToduError", async () => {
    const request = vi.fn().mockResolvedValue({
      ok: false,
      error: {
        code: "DAEMON_UNAVAILABLE",
        message: "socket missing",
      },
    });

    const client = createDaemonToduClient({ request });

    const result = await client.project.list();

    expect(result).toEqual({
      ok: false,
      error: {
        type: "storage",
        message: "project.list failed (DAEMON_UNAVAILABLE): socket missing",
      },
    });
  });
});
