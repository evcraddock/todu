import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { createPlanningNamespace } from "./planning.js";
import { initBootstrapStorage } from "./storage.js";

it("keeps category membership editable after a failed first flush without undoing a later save", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "todu-quarter-plan-"));
  const storage = await initBootstrapStorage(directory);
  try {
    const flush = vi.fn(async () => storage.repo.flush([storage.catalog.documentId]));
    const planning = createPlanningNamespace(storage.catalog, flush, () => {
      throw new Error("No evidence needed for saving a plan");
    });
    const initial = {
      focusProjects: [],
      goals: [],
      lifeCategories: [{ id: "music", name: "Music" }],
    };
    const changed = { ...initial, lifeCategories: [{ id: "work", name: "Work" }] };
    flush.mockRejectedValueOnce(new Error("Storage unavailable"));
    expect((await planning.saveQuarter("2031-Q1", initial)).ok).toBe(false);
    expect(await planning.getQuarter("2031-Q1")).toEqual({ ok: true, value: null });
    expect((await planning.saveQuarter("2031-Q1", changed)).ok).toBe(true);

    const pending = Promise.withResolvers<void>();
    flush.mockReturnValueOnce(pending.promise);
    const firstSave = planning.saveQuarter("2031-Q2", initial);
    const updated = {
      ...initial,
      goals: [{ id: "music", name: "Music", outcome: "Play piano", success: "" }],
    };
    expect((await planning.saveQuarter("2031-Q2", updated)).ok).toBe(true);
    pending.reject(new Error("First write failed"));
    expect((await firstSave).ok).toBe(false);
    expect(await planning.getQuarter("2031-Q2")).toEqual({ ok: true, value: updated });
  } finally {
    await storage.close();
    fs.rmSync(directory, { recursive: true });
  }
});
