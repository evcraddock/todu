import assert from "node:assert/strict";
import { test } from "node:test";
import { loadQuarterlyReviewPrompt } from "./quarterly-review-prompt.mjs";

test("loads the versioned app-owned quarterly review instructions", async () => {
  const prompt = await loadQuarterlyReviewPrompt();
  assert.equal(prompt.version, "quarterly-review-v7");
  assert.match(prompt.instructions, /Work is not Education, and Family is not Health/);
  assert.match(prompt.instructions, /500–650 words/);
  assert.match(prompt.instructions, /Open with \*\*Journal Summary\*\*/);
  assert.match(prompt.instructions, /reflection sections/);
  assert.match(prompt.instructions, /whether the sign was met/);
  assert.match(prompt.instructions, /Insufficient evidence/);
});

test("keeps the reviewer distinct from the user, including in the journal narrative", async () => {
  const { instructions } = await loadQuarterlyReviewPrompt();
  const text = instructions.replace(/\s+/g, " ");
  assert.match(text, /independent reviewer/);
  assert.match(text, /Address the user as “you” throughout, including the Journal Summary/);
  assert.match(text, /Never write in the user's first-person voice/);
  assert.match(text, /Distinguish reflections .*recorded evidence .*your interpretations/);
  assert.match(text, /Never attribute thoughts, feelings, or motives the user did not express/);
});
