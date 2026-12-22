import type { ReactNode } from "react";
import { Icon } from "./Icon.js";
import { MarkdownEditor } from "./MarkdownEditor.js";

const ratings = {
  excellent: { label: "Excellent", symbol: "✦", style: "excellent" },
  "on track": { label: "On track", icon: "check", style: "on-track" },
  "needs attention": { label: "Needs attention", icon: "warning", style: "attention" },
  "insufficient evidence": { label: "Insufficient evidence", symbol: "?", style: "unknown" },
} as const;

type ReviewBlock =
  | { markdown: string }
  | {
      title: string;
      rating: (typeof ratings)[keyof typeof ratings];
      evidence: string;
      result?: { label: string; explanation: string };
    };

const ratingLine =
  /^\s*\*\*(?:Rating:\s*)?(Excellent|On track|Needs attention|Insufficient evidence)[.!]?\*\*\s*(?:[—–:-]\s*)?/i;
const signOfProgress =
  /\*\*Sign of progress(?::\s*(met|partly met|partially met|not met|unverified)[.!]?)?:?\*\*\s*:?[ \t]*/i;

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
        rating: ratings[rating[1].toLowerCase() as keyof typeof ratings],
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
  const blocks = splitQuarterReview(markdown);
  if (!blocks.some((block) => "rating" in block)) {
    return <MarkdownEditor value={markdown} editable={false} />;
  }
  return (
    <div className="quarter-review-report">
      {blocks.map((block) =>
        "markdown" in block ? (
          <div className="quarter-review-prose" key={`prose-${block.markdown}`}>
            <MarkdownEditor value={block.markdown} editable={false} />
          </div>
        ) : (
          <section className="quarter-review-card" key={`rated-${block.title}`}>
            <header className="quarter-review-card-heading">
              <h4>{block.title}</h4>
              <span className={`quarter-rating quarter-rating--${block.rating.style}`}>
                <span className="quarter-rating-icon" aria-hidden="true">
                  {"icon" in block.rating ? (
                    <Icon name={block.rating.icon} size={14} />
                  ) : (
                    block.rating.symbol
                  )}
                </span>
                {block.rating.label}
              </span>
            </header>
            {block.evidence && <MarkdownEditor value={block.evidence} editable={false} />}
            {block.result && (
              <div className="quarter-review-goal-check">
                <p className="quarter-review-goal-check-label">
                  <strong>Sign of progress</strong>
                  {block.result.label && <span>{block.result.label}</span>}
                </p>
                {block.result.explanation && (
                  <MarkdownEditor value={block.result.explanation} editable={false} />
                )}
              </div>
            )}
          </section>
        ),
      )}
    </div>
  );
}
