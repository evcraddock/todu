import { describe, expect, it, vi } from "vitest";
import { quarterReviewContent } from "./quarter-review.js";

const originalPlan = {
  focusProjects: [{ id: "a", name: "Project A" }],
  goals: [{ id: "a", name: "Project A", outcome: "Ship", success: "Published" }],
};
const reflections = {
  impression: "A busy quarter",
  sections: [{ id: "a", name: "Project A", wentWell: "Design", couldImprove: "Testing" }],
};
function evidence(...notes: string[]) {
  return {
    bounds: { period: "2026-Q4" },
    counts: { completedTasks: 1, completedRecurringOccurrences: 0 },
    evidenceLimits: ["Dates are estimates."],
    completedTasks: [{ source: "done" }],
    scheduledTasks: [],
    canceledTasks: [{ source: "canceled" }],
    taskComments: [{ source: "comment" }],
    journal: notes.map((content, index) => ({ source: `note-${index}`, content })),
    habits: [{ source: "habit" }],
    newProjects: [{ source: "project" }],
  } as unknown as Parameters<typeof quarterReviewContent>[2];
}

describe("quarterReviewContent", () => {
  it("keeps the original request when the evidence fits", async () => {
    const facts = evidence("A highlight");
    const summarize = vi.fn();
    const result = await quarterReviewContent(originalPlan, reflections, facts, 8192, summarize);
    expect(result).toBe(JSON.stringify({ originalPlan, reflections, ...facts }));
    expect(summarize).not.toHaveBeenCalled();
  });

  it("sends every record once under the byte cap and keeps original context for synthesis", async () => {
    const facts = evidence("🎹".repeat(40_000), "é".repeat(65_000));
    const batches: string[] = [];
    const result = await quarterReviewContent(
      originalPlan,
      reflections,
      facts,
      300_000,
      async (batch) => {
        expect(Buffer.byteLength(batch)).toBeLessThanOrEqual(256_000);
        return `digest ${batches.push(batch)}`;
      },
    );
    expect(batches).toHaveLength(2);
    const { bounds, counts, evidenceLimits, ...records } = facts;
    expect(batches.flatMap((batch) => JSON.parse(batch))).toEqual(
      Object.entries(records).flatMap(([kind, values]) => values.map((value) => ({ kind, value }))),
    );
    expect(JSON.parse(result)).toEqual({
      originalPlan,
      reflections,
      bounds,
      counts,
      evidenceLimits,
      journalEntryCount: 2,
      evidenceSummaries: ["digest 1", "digest 2"],
    });
  });

  it.each([15, 30])(
    "budgets for token-dense input and response space with %i records",
    async (count) => {
      // The smaller fixture fits the old direct request, the larger one hit the batch path.
      const facts = evidence(...Array(count).fill("1,".repeat(5000)));
      const journal: unknown[] = [];
      let calls = 0;
      const result = await quarterReviewContent(
        originalPlan,
        reflections,
        facts,
        128_000,
        async (batch) => {
          expect(Buffer.byteLength(batch) + 8192).toBeLessThanOrEqual(128_000);
          for (const record of JSON.parse(batch)) {
            if (record.kind === "journal") journal.push(record.value);
          }
          return `digest ${++calls}`;
        },
      );
      expect(calls).toBeGreaterThan(1);
      expect(journal).toEqual(facts.journal);
      expect(Buffer.byteLength(result) + 8192).toBeLessThanOrEqual(128_000);
      expect(JSON.parse(result).evidenceSummaries).toHaveLength(calls);
    },
  );

  it("splits a single oversized record without corrupting escaped text or Unicode", async () => {
    const facts = evidence('🥁\n"\\'.repeat(1500));
    const fragments: string[] = [];
    const result = await quarterReviewContent(null, reflections, facts, 8192, async (batch) => {
      expect(Buffer.byteLength(batch)).toBeLessThanOrEqual(4096);
      for (const record of JSON.parse(batch)) {
        if (record.kind !== "journal") continue;
        expect(record.index).toBe(0);
        expect(record.part).toBe(fragments.length);
        expect(record.fragment).not.toMatch(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/);
        fragments.push(record.fragment);
      }
      return "digest";
    });
    expect(fragments.length).toBeGreaterThan(1);
    expect(JSON.parse(fragments.join(""))).toEqual(facts.journal[0]);
    expect(Buffer.byteLength(result)).toBeLessThanOrEqual(4096);
  });

  it("reduces large summaries in further bounded batches", async () => {
    const facts = evidence(...Array(4).fill("a".repeat(3000)));
    const reduced: string[] = [];
    const result = await quarterReviewContent(null, reflections, facts, 8192, async (batch) => {
      expect(Buffer.byteLength(batch)).toBeLessThanOrEqual(4096);
      const items = JSON.parse(batch);
      if (items[0].kind === "evidenceSummaries") {
        for (const item of items) reduced.push(item.value.split(":")[0]);
        return "combined";
      }
      return `${items.find((item: { kind: string }) => item.kind === "journal").value.source}:${"x".repeat(1600)}`;
    });
    expect(reduced).toEqual(["note-0", "note-1", "note-2", "note-3"]);
    expect(JSON.parse(result).evidenceSummaries).toEqual(["combined", "combined"]);
    expect(Buffer.byteLength(result)).toBeLessThanOrEqual(4096);
  });

  it("stops on non-shrinking summaries rather than looping or dropping a batch", async () => {
    const summarize = vi.fn(async () => "x".repeat(3000));
    const facts = evidence("a".repeat(3000), "b".repeat(3000));
    await expect(quarterReviewContent(null, reflections, facts, 8192, summarize)).rejects.toThrow(
      /could not condense/,
    );
    expect(summarize).toHaveBeenCalledTimes(4);
  });

  it("does not summarize the user's own text to fit a small model", async () => {
    const summarize = vi.fn();
    const large = { ...reflections, impression: "x".repeat(5000) };
    await expect(quarterReviewContent(null, large, evidence(), 8192, summarize)).rejects.toThrow(
      /original plan and reflections/,
    );
    expect(summarize).not.toHaveBeenCalled();
  });
});
