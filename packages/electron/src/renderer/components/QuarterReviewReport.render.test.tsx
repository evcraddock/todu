/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { QuarterReviewReport } from "./QuarterReviewReport.js";

afterEach(cleanup);

it("renders saved prose, ratings and goal checks in one read-only document", async () => {
  const markdown = [
    "# Journal Summary",
    "You described a memorable trip.",
    "## Website",
    "**On track** — Two readers found the new link.",
    "**Sign of progress: partly met.** The contact page still needs testing.",
    "## Work",
    "**Rating: Needs attention** — The handoff stalled.",
    "## New projects",
    "You started a second site.",
  ].join("\n\n");
  render(<QuarterReviewReport markdown={markdown} />);
  const article = screen.getByRole("article");
  const report = within(article);
  expect((await report.findAllByRole("heading")).map((heading) => heading.textContent)).toEqual([
    "Journal Summary",
    "Website",
    "Work",
    "New projects",
  ]);
  expect(article.classList.contains("review-report")).toBe(true);
  expect(article.querySelectorAll('.tiptap[contenteditable="false"]')).toHaveLength(1);
  expect(article.querySelector(".quarter-review-card")).toBeNull();
  expect(report.getByText("On track").tagName).toBe("STRONG");
  expect(report.getByText("Sign of progress: partly met.").tagName).toBe("STRONG");
  expect(report.getByText("Rating: Needs attention").tagName).toBe("STRONG");
  expect(article.textContent).toContain("The contact page still needs testing.");
});
