import { describe, expect, it } from "vitest";
import { summarizeQuarterHabit } from "./quarter-review-evidence.js";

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
