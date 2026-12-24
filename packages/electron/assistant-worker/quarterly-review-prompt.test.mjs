import assert from "node:assert/strict";
import { test } from "node:test";
import { loadQuarterlyReviewPrompt } from "./quarterly-review-prompt.mjs";

test("loads the versioned app-owned quarterly review instructions", async () => {
  const prompt = await loadQuarterlyReviewPrompt();
  assert.equal(prompt.version, "quarterly-review-v6");
  assert.match(prompt.instructions, /Work is not Education, and Family is not Health/);
  assert.match(prompt.instructions, /500–650 words/);
  assert.match(prompt.instructions, /Open with \*\*Journal Summary\*\*/);
  assert.match(prompt.instructions, /reflection sections/);
  assert.match(prompt.instructions, /whether the sign was met/);
  assert.match(prompt.instructions, /Insufficient evidence/);
});
