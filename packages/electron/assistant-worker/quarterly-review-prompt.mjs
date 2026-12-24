import { readFile } from "node:fs/promises";

export const quarterlyReviewPromptVersion = "quarterly-review-v6";

export async function loadQuarterlyReviewPrompt() {
  const url = new URL(`./prompts/${quarterlyReviewPromptVersion}.md`, import.meta.url);
  return { version: quarterlyReviewPromptVersion, instructions: await readFile(url, "utf8") };
}
