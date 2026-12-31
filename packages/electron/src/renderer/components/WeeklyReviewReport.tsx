import type { WeekReviewReport } from "@todu/core/browser";
import { useState } from "react";
import type { ReviewTaskScope } from "../types/window.js";
import { ConfirmDialog } from "./ConfirmDialog.js";
import { MarkdownEditor } from "./MarkdownEditor.js";

export function WeeklyReviewReport({
  report,
  weekStart,
  weekEnd,
  busy,
  onRegenerate,
  onOpenProject,
  onViewTasks,
}: {
  report: WeekReviewReport;
  weekStart: string;
  weekEnd: string;
  busy: boolean;
  onRegenerate: () => void;
  onOpenProject?: (id: string) => void;
  onViewTasks?: (scope: ReviewTaskScope) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <article className="review-report weekly-report">
      <div className="plan-project-heading">
        <span>
          {weekStart} through {weekEnd}
        </span>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={busy}
          onClick={() => setConfirming(true)}
        >
          Regenerate review
        </button>
      </div>
      {confirming && (
        <ConfirmDialog
          title="Regenerate this weekly review?"
          message="This will use the current records and life categories. The saved review will be replaced only if the new review succeeds."
          confirmIcon="save"
          confirmLabel="Regenerate"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            onRegenerate();
          }}
        />
      )}
      <h4>Overview</h4>
      <MarkdownEditor value={report.overview} editable={false} />
      <h4>Journal Summary</h4>
      <MarkdownEditor
        value={report.journal || "No journal highlights recorded."}
        editable={false}
      />
      <h4>Project Activity</h4>
      {report.projects.length === 0 && <p>No project summaries in this review.</p>}
      {report.projects.map((project) => (
        <section key={project.id}>
          <div className="plan-project-heading">
            <h5>
              {onOpenProject ? (
                <button
                  type="button"
                  className="plan-project-link"
                  onClick={() => onOpenProject(project.id)}
                >
                  {project.name}
                </button>
              ) : (
                project.name
              )}
            </h5>
            {project.taskCount > 0 && onViewTasks && (
              <button
                type="button"
                className="btn btn-secondary"
                aria-label={`View ${project.taskCount} review tasks for ${project.name}`}
                onClick={() =>
                  onViewTasks({
                    projectId: project.id,
                    projectName: project.name,
                    periodLabel: `${weekStart} through ${weekEnd}`,
                    weekStart,
                    weekEnd,
                    taskIds: project.taskIds,
                  })
                }
              >
                View tasks ({project.taskCount})
              </button>
            )}
          </div>
          <MarkdownEditor value={project.summary} editable={false} />
        </section>
      ))}
      <h4>Life Categories</h4>
      {report.categories.map((category) => (
        <section key={category.id}>
          <h5>{category.name}</h5>
          <MarkdownEditor value={category.summary} editable={false} />
          {category.rating !== "No quarterly goal set" && (
            <p className="quarter-plan-empty">
              Quarterly goal: <strong>{category.rating}</strong>
            </p>
          )}
        </section>
      ))}
      {report.focusAlignment && (
        <>
          <h4>Focus Alignment</h4>
          <MarkdownEditor value={report.focusAlignment} editable={false} />
        </>
      )}
      {report.lookingAhead && (
        <>
          <h4>Looking Ahead</h4>
          <MarkdownEditor value={report.lookingAhead} editable={false} />
        </>
      )}
    </article>
  );
}
