import { beforeEach, describe, expect, it, vi } from "vitest";
import { editTask, listProjects, panelData } from "./panel-data.js";

import { repositoryAt } from "./repository.js";

vi.mock("./repository.js", () => ({ repositoryAt: vi.fn() }));
const repo = { provider: "github", targetRef: "itscratic/drewcraddock-website" };
const folder = { cwd: "/work/drewcraddock.com" };
const explicit = { projectId: "p" };
beforeEach(() => {
  vi.mocked(repositoryAt).mockReset().mockResolvedValue(repo);
});
const binding = { ...repo, projectId: "p", targetKind: "repository", enabled: false };
function fixture(rows: Record<string, unknown>) {
  return vi.fn(async <T>(method: string, _params?: Record<string, unknown>) => {
    if (!(method in rows)) throw new Error(`Unexpected request: ${method}`);
    return rows[method] as T;
  });
}
describe("Todu panel", () => {
  it("selects the folder's project without consulting Git or a conflicting binding", async () => {
    const rpc = fixture({
      "project.list": [
        { id: "from-folder", name: "drewcraddock.com" },
        { id: "p", name: "drewcraddock-website" },
      ],
      "integration.list": [binding],
      "project.get": { name: "drewcraddock.com" },
      "task.list": [{ id: "folder-task", title: "Folder task" }],
    });
    expect(await panelData(folder, rpc)).toMatchObject({
      project: "drewcraddock.com",
      tasks: [{ id: "folder-task" }],
    });
    expect(rpc).toHaveBeenCalledWith("task.list", {
      filter: { projectId: "from-folder", status: ["active", "inprogress", "waiting"] },
    });
    expect(repositoryAt).not.toHaveBeenCalled();
  });
  it("does not guess when multiple projects share the folder name", async () => {
    const rpc = fixture({
      "project.list": ["p", "q"].map((id) => ({ id, name: "drewcraddock.com" })),
    });
    await expect(panelData(folder, rpc)).rejects.toThrow("Multiple Todu projects");
    expect(repositoryAt).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("falls back to the unique repository binding on a folder miss, even when sync is disabled", async () => {
    const rpc = fixture({
      "project.list": [],
      "integration.list": [
        binding,
        { ...binding, targetKind: "other" },
        { ...binding, targetRef: "elsewhere/app" },
      ],
      "project.get": { name: "Custom name" },
      "task.list": [
        { id: "a", title: "Alpha", status: "active", priority: "medium" },
        { id: "b", title: "Beta", status: "inprogress", priority: "high" },
      ],
    });
    expect(await panelData(folder, rpc)).toMatchObject({
      project: "Custom name",
      tasks: [
        { id: "b", priority: "high" },
        { id: "a", priority: "medium" },
      ],
    });
    expect(rpc).toHaveBeenCalledWith("task.list", {
      filter: { projectId: "p", status: ["active", "inprogress", "waiting"] },
    });
  });
  it("combines status and priority without losing the project scope", async () => {
    const rpc = fixture({
      "integration.list": [binding],
      "project.get": { name: "App" },
      "task.list": [],
    });
    await panelData(explicit, rpc, undefined, { status: "done", priority: "high" });
    expect(rpc).toHaveBeenCalledWith("task.list", {
      filter: { projectId: "p", status: "done", priority: "high" },
    });
    await panelData(explicit, rpc, undefined, { status: "all", priority: "low" });
    expect(rpc).toHaveBeenCalledWith("task.list", { filter: { projectId: "p", priority: "low" } });
  });
  it("distinguishes duplicate project names in the picker without changing their IDs", async () => {
    const rpc = fixture({
      "project.list": [
        { id: "x", name: "App" },
        { id: "y", name: "App" },
        { id: "z", name: "Other" },
      ],
    });
    expect((await listProjects(rpc)).projects).toMatchObject([
      { id: "x", label: "App · x" },
      { id: "y", label: "App · y" },
      { id: "z", label: "Other" },
    ]);
  });
  it("lists projects by name and scopes explicit selections independently of the repository", async () => {
    const rpc = fixture({
      "project.list": [
        { id: "b", name: "Zed" },
        { id: "a", name: "Alpha" },
      ],
      "project.get": { name: "Zed" },
      "task.list": [],
      "task.get": { projectId: "a" },
    });
    expect(await listProjects(rpc)).toMatchObject({ projects: [{ id: "a" }, { id: "b" }] });
    rpc.mockClear();
    await panelData({ projectId: "b" }, rpc);
    expect(rpc).not.toHaveBeenCalledWith("project.list", {});
    expect(repositoryAt).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledWith("task.list", {
      filter: { projectId: "b", status: ["active", "inprogress", "waiting"] },
    });
    await expect(panelData({ projectId: "b" }, rpc, "other")).rejects.toThrow("no longer belongs");
  });
  it.each([{ status: "done" } as const, { priority: "low" } as const])(
    "writes only the chosen task field: %o",
    async (edit) => {
      const rpc = fixture({
        "task.get": { projectId: "p" },
        "task.update": { id: "t", status: "done", priority: "low" },
      });
      expect(await editTask(rpc, "p", "t", edit)).toEqual({
        id: "t",
        status: "done",
        priority: "low",
        statusChoices: ["active", "done"],
      });
      expect(rpc).toHaveBeenCalledWith("task.update", { id: "t", input: edit });
    },
  );
  it("does not write when the task is outside the displayed project", async () => {
    const rpc = fixture({ "task.get": { projectId: "other" } });
    await expect(editTask(rpc, "p", "t", { status: "done" })).rejects.toThrow("no longer belongs");
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("reports missing and ambiguous bindings without reading any project", async () => {
    await expect(
      panelData(folder, fixture({ "project.list": [], "integration.list": [] })),
    ).rejects.toThrow("No Todu project registered");
    await expect(
      panelData(folder, fixture({ "project.list": [], "integration.list": [binding, binding] })),
    ).rejects.toThrow("Multiple Todu bindings");
  });
  it("reads the selected task and its comments with authors and timestamps", async () => {
    const rpc = fixture({
      "integration.list": [binding],
      "project.get": { name: "Custom name" },
      "task.get": {
        projectId: "p",
        title: "One",
        description: "Body",
        status: "canceled",
        priority: "low",
      },
      "note.list": [
        { author: "Old", authorActorId: "alice", createdAt: "2026-01-01", content: "Discussion" },
      ],
      "actor.list": [{ id: "alice", displayName: "Alice" }],
    });
    expect(await panelData(explicit, rpc, "task-1")).toMatchObject({
      project: "Custom name",
      description: "Body",
      statusChoices: ["active", "canceled"],
      priority: "low",
      comments: [{ author: "Alice", createdAt: "2026-01-01", content: "Discussion" }],
    });
    expect(rpc).toHaveBeenCalledWith("note.list", {
      filter: { entityType: "task", entityId: "task-1" },
    });
  });
  it("does not return details for a selection moved to a different project", async () => {
    await expect(
      panelData(explicit, fixture({ "task.get": { projectId: "other" } }), "t"),
    ).rejects.toThrow("no longer belongs");
  });
});
