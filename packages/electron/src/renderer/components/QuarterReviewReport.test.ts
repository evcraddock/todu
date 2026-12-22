import { expect, it } from "vitest";
import { splitQuarterReview } from "./QuarterReviewReport.js";

it("separates a generated rating, evidence, and goal check without changing the summary", () => {
  const report = [
    "# Journal Summary",
    "A short narrative.",
    "## Website",
    "**On track** — Two readers found the new link.",
    "**Sign of progress: partly met.** The contact page still needs testing.",
    "## Work",
    "**Rating: Needs attention** — The handoff stalled.",
    "## New projects",
    "An unrated note.",
  ].join("\n");
  expect(splitQuarterReview(report)).toEqual([
    { markdown: "# Journal Summary\nA short narrative.\n" },
    {
      title: "Website",
      rating: expect.objectContaining({ label: "On track" }),
      evidence: "Two readers found the new link.",
      result: { label: "partly met", explanation: "The contact page still needs testing." },
    },
    {
      title: "Work",
      rating: expect.objectContaining({ label: "Needs attention" }),
      evidence: "The handoff stalled.",
    },
    { markdown: "## New projects\nAn unrated note." },
  ]);
});

it("leaves older reviews without ratings unchanged", () => {
  const markdown = "## Work\nA review with no rating.";
  expect(splitQuarterReview(markdown)).toEqual([{ markdown }]);
});
