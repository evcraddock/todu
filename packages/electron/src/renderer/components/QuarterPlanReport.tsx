import type { QuarterPlanInput } from "@todu/core";
import { MarkdownEditor } from "./MarkdownEditor.js";

type Goal = { outcome: string; success: string };
type Area = { id: string; name: string };

function PlanCard({ area, goal }: { area: Area; goal?: Goal }) {
  const outcome = goal?.outcome.trim();
  return (
    <article className="quarter-plan-card">
      <h5>{area.name}</h5>
      {outcome ? (
        <>
          <div className="quarter-plan-card-outcome">
            <MarkdownEditor value={outcome} editable={false} />
          </div>
          {goal?.success.trim() && (
            <div className="quarter-plan-card-progress">
              <strong>Sign of progress</strong>
              <MarkdownEditor value={goal.success} editable={false} />
            </div>
          )}
        </>
      ) : (
        <p className="quarter-plan-empty">No goal set.</p>
      )}
    </article>
  );
}

export function QuarterPlanReport({
  focusProjects,
  sections,
  goals,
}: {
  focusProjects: QuarterPlanInput["focusProjects"];
  sections: Area[];
  goals: Record<string, Goal>;
}) {
  const sectionGoals = sections.filter(({ id }) => goals[id]?.outcome.trim());
  return (
    <div className="quarter-plan-report">
      <section aria-label="Focus Projects">
        <h4>Focus Projects</h4>
        {focusProjects.length ? (
          <div className="quarter-plan-grid">
            {focusProjects.map((project) => (
              <PlanCard key={project.id} area={project} goal={goals[project.id]} />
            ))}
          </div>
        ) : (
          <p className="quarter-plan-empty">No focus projects selected.</p>
        )}
      </section>
      <section aria-label="Goals">
        <h4>Goals</h4>
        {sectionGoals.length ? (
          <div className="quarter-plan-grid">
            {sectionGoals.map((section) => (
              <PlanCard key={section.id} area={section} goal={goals[section.id]} />
            ))}
          </div>
        ) : (
          <p className="quarter-plan-empty">No goals outside Focus Projects.</p>
        )}
      </section>
    </div>
  );
}
