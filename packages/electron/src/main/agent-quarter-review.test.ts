import type { Todu } from "@todu/engine";
import type { BrowserWindow } from "electron";
import { expect, it, vi } from "vitest";
import { setupAgent, teardownAgent } from "./agent.js";

const { handlers, request, registerModel } = vi.hoisted(() => ({
  registerModel: vi.fn(async () => ({ provider: "test", modelId: "mock" })),
  handlers: new Map<string, (event: unknown, period: string) => Promise<unknown>>(),
  request: vi.fn(),
}));
vi.mock("electron", () => ({
  ipcMain: { handle: handlers.set.bind(handlers), removeHandler: handlers.delete.bind(handlers) },
}));
vi.mock("./settings.js", () => ({
  loadSettings: () => ({ provider: "test", modelId: "mock", timezone: "UTC" }),
}));
vi.mock("./models.js", () => ({
  models: { getModel: () => ({ id: "mock", contextWindow: 16384 }) },
}));
vi.mock("./oauth.js", () => ({ loadOAuthCredentials: () => null, OAUTH_PROVIDER_ALIASES: {} }));
vi.mock("./tools.js", () => ({ createToduTools: () => [] }));
vi.mock("./durable-agent-worker.js", () => ({
  DurableAgentWorker: class {
    isAvailable = true;
    registerModel = registerModel;
    request = request;
    close = vi.fn();
  },
}));

it("preserves saved reflections on a failed batch and saves only the complete review on retry", async () => {
  const reflections = { impression: "Good", sections: [] };
  const saved = { ...reflections, analysis: { markdown: "Earlier report" } };
  const saveQuarterReview = vi.fn(async () => ({ ok: true }));
  const planning = {
    getQuarter: async () => ({ ok: true, value: null }),
    getQuarterReview: async () => ({ ok: true, value: saved }),
    getQuarterEvidence: async () => ({
      ok: true,
      value: { journal: [{ content: "a".repeat(6000) }, { content: "b".repeat(6000) }] },
    }),
    saveQuarterReview,
  };
  request
    .mockResolvedValueOnce({ markdown: "First" })
    .mockRejectedValueOnce(new Error("Batch failed"))
    .mockResolvedValueOnce({ markdown: "First" })
    .mockResolvedValueOnce({ markdown: "Second" })
    .mockResolvedValueOnce({ markdown: "Complete", promptVersion: "review" });
  setupAgent({ planning } as unknown as Todu, {} as BrowserWindow);
  try {
    const generate = handlers.get("todu:planning:generate-quarter-review");
    if (!generate) throw new Error("Missing quarterly review handler");
    await expect(generate(null, "2026-Q4")).rejects.toThrow("Batch failed");
    expect(saveQuarterReview).not.toHaveBeenCalled();
    await generate(null, "2026-Q4");
    expect(request.mock.calls.map(([method]) => method)).toEqual([
      "quarterly-evidence",
      "quarterly-evidence",
      "quarterly-evidence",
      "quarterly-evidence",
      "review",
    ]);
    expect(registerModel).toHaveBeenCalledWith(expect.anything(), true, 4096);
    const final = JSON.parse(request.mock.calls[4][1].content);
    expect(final.reflections).toEqual(reflections);
    expect(final.evidenceSummaries).toEqual(["First", "Second"]);
    expect(saveQuarterReview).toHaveBeenCalledExactlyOnceWith("2026-Q4", {
      ...reflections,
      analysis: {
        markdown: "Complete",
        promptVersion: "review",
        modelId: "mock",
        generatedAt: expect.any(String),
      },
    });
  } finally {
    teardownAgent();
  }
});
