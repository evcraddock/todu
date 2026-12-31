import type { ReactNode } from "react";
import { MarkdownEditor } from "./MarkdownEditor.js";

type ReviewBlock =
  | { markdown: string }
  | {
      title: string;
      rating: string;
      evidence: string;
      result?: { label: string; explanation: string };
    };

const ratingLine =
  /^\s*\*\*(?:Rating:\s*)?(Excellent|On track|Needs attention|Insufficient evidence)[.!]?\*\*\s*(?:[—–:-]\s*)?/i;
const signOfProgress =
  /\*\*Sign of progress(?::\s*(met|partly met|partially met|not met|unverified)[.!]?)?:?\*\*\s*:?[ \t]*/i;

/** Extract assessment text for goal planning, not for rendering the report. */
export function splitQuarterReview(markdown: string): ReviewBlock[] {
  return markdown
    .split(/(?=^#{1,6}[ \t]+)/m)
    .filter((part) => part.trim())
    .map((part) => {
      const section = /^#{1,6}\s+([^\n]+)\n([\s\S]*)/.exec(part);
      const rating = section && ratingLine.exec(section[2]);
      if (!section || !rating) return { markdown: part };
      const body = section[2].slice(rating[0].length).trim();
      const progress = signOfProgress.exec(body);
      return {
        title: section[1].trim(),
        rating: rating[1],
        evidence: (progress ? body.slice(0, progress.index) : body).trim(),
        ...(progress
          ? {
              result: {
                label: progress[1] ?? "",
                explanation: body.slice(progress.index + progress[0].length).trim(),
              },
            }
          : {}),
      };
    });
}

export function QuarterReviewReport({ markdown }: { markdown: string }): ReactNode {
  return (
    <article className="review-report quarter-review-report">
      <MarkdownEditor value={markdown} editable={false} />
    </article>
  );
}
