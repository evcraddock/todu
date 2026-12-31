import { EventEmitter } from "node:events";
import type { Api, Model } from "@earendil-works/pi-ai";
import { expect, it, vi } from "vitest";
import { DurableAgentWorker } from "./durable-agent-worker.js";
import { quarterReviewContent, quarterReviewOutputLimit } from "./quarter-review.js";

const { fork, streamSimple } = vi.hoisted(() => ({ fork: vi.fn(), streamSimple: vi.fn() }));
vi.mock("electron", () => ({ app: { isPackaged: false }, utilityProcess: { fork } }));
vi.mock("./models.js", () => ({ models: { streamSimple } }));
vi.mock("./config.js", () => ({ loadElectronConfig: () => ({ storagePath: "/test" }) }));

it("caps provider output on dense batches and the final review without changing other workflows", async () => {
  const child = Object.assign(new EventEmitter(), { postMessage: vi.fn() });
  fork.mockReturnValue(child);
  streamSimple.mockReturnValue({ async *[Symbol.asyncIterator]() {}, result: async () => ({}) });
  const worker = new DurableAgentWorker([], vi.fn());
  child.emit("message", { type: "ready" });
  const model = {
    id: "mock",
    provider: "test",
    contextWindow: 128_000,
    maxTokens: 16_384,
  } as Model<Api>;
  const review = await worker.registerModel(
    model,
    true,
    quarterReviewOutputLimit(model.contextWindow),
  );
  const weekly = await worker.registerModel(model, true);
  expect(weekly).not.toEqual(review);
  const send = (ref: typeof review, content: string, maxTokens?: number) => {
    child.emit("message", {
      type: "host-request",
      id: String(streamSimple.mock.calls.length),
      method: "stream",
      params: {
        model: ref,
        input: { messages: [{ role: "user", content }] },
        options: { maxTokens },
      },
    });
  };
  const evidence = {
    journal: Array.from({ length: 12 }, () => ({ content: "1,".repeat(4800) })),
  } as unknown as Parameters<typeof quarterReviewContent>[2];
  const final = await quarterReviewContent(
    null,
    { impression: "", sections: [] },
    evidence,
    model.contextWindow,
    async (batch) => {
      send(review, batch, model.maxTokens);
      return "Digest";
    },
  );
  send(review, final);
  expect(streamSimple).toHaveBeenCalledTimes(3);
  for (const [registered, input, options] of streamSimple.mock.calls) {
    expect(registered.maxTokens).toBe(8192);
    expect(options.maxTokens).toBe(8192);
    expect(
      Buffer.byteLength(input.messages[0].content) + 5120 + options.maxTokens,
    ).toBeLessThanOrEqual(model.contextWindow);
  }
  send(weekly, "Weekly review");
  expect(streamSimple.mock.lastCall?.[0].maxTokens).toBe(16_384);
  expect(streamSimple.mock.lastCall?.[2].maxTokens).toBeUndefined();
});
