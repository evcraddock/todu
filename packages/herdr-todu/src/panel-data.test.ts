import { describe, expect, it, vi } from "vitest";
import { panelData } from "./panel-data.js";

const repo = { provider: "github", targetRef: "example/app" };
const binding = { ...repo, projectId: "p", targetKind: "repository", enabled: false };
function fixture(rows: Record<string, unknown>) {
  return vi.fn(async <T>(method: string, _params?: Record<string, unknown>) => {
    if (!(method in rows)) throw new Error(`Unexpected request: ${method}`);
    return rows[method] as T;
  });
}
describe("read-only Todu panel", () => {
  it("uses the unique repository binding, even when sync is disabled", async () => {
    const rpc = fixture({
      "integration.list": [
        binding,
        { ...binding, targetKind: "other" },
        { ...binding, targetRef: "elsewhere/app" },
      ],
      "project.get": { name: "Custom name" },
      "task.list": [
        { id: "a", title: "Alpha", status: "active" },
        { id: "b", title: "Beta", status: "inprogress" },
      ],
    });
    expect(await panelData(repo, rpc)).toMatchObject({
      project: "Custom name",
      tasks: [{ id: "b" }, { id: "a" }],
    });
    expect(rpc).toHaveBeenCalledWith("task.list", {
      filter: { projectId: "p", status: ["active", "inprogress", "waiting"] },
    });
  });
  it("reports missing and ambiguous bindings without reading any project", async () => {
    await expect(panelData(repo, fixture({ "integration.list": [] }))).rejects.toThrow(
      "No Todu project registered",
    );
    await expect(
      panelData(repo, fixture({ "integration.list": [binding, binding] })),
    ).rejects.toThrow("Multiple Todu bindings");
  });
  it("reads the selected task and its comments with authors and timestamps", async () => {
    const rpc = fixture({
      "integration.list": [binding],
      "task.get": { projectId: "p", title: "One", description: "Body" },
      "note.list": [
        { author: "Old", authorActorId: "alice", createdAt: "2026-01-01", content: "Discussion" },
      ],
      "actor.list": [{ id: "alice", displayName: "Alice" }],
    });
    expect(await panelData(repo, rpc, "task-1")).toMatchObject({
      description: "Body",
      comments: [{ author: "Alice", createdAt: "2026-01-01", content: "Discussion" }],
    });
    expect(rpc).toHaveBeenCalledWith("note.list", {
      filter: { entityType: "task", entityId: "task-1" },
    });
  });
  it("does not return details for a selection moved to a different project", async () => {
    await expect(
      panelData(
        repo,
        fixture({ "integration.list": [binding], "task.get": { projectId: "other" } }),
        "t",
      ),
    ).rejects.toThrow("no longer belongs");
  });
});
