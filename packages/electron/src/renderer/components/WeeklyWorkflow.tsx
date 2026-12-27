import { useQuery } from "@tanstack/react-query";
import type { WeeklyPlanAdjustment } from "@todu/core";
import type { ProjectFilter, TaskId, WeekPlanInput, WeekReviewReport } from "@todu/core/browser";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useProjects, useTasks, useUpdateTask } from "../hooks/useTodu.js";
import { readLifeCategories } from "../lib/quarter-workspace.js";
import {
  readWeekWorkspace,
  type WeekWorkspace,
  weekDraft,
  writeWeekWorkspace,
} from "../lib/week-workspace.js";
import type { ReviewTaskScope } from "../types/window.js";
import { FocusProjectPicker } from "./FocusProjectPicker.js";
import { GoalPlanningChat } from "./GoalPlanningChat.js";
import { MarkdownEditor } from "./MarkdownEditor.js";
import { PlanReviewTabs } from "./PlanReviewTabs.js";
import { WeeklyReviewReport } from "./WeeklyReviewReport.js";

const intentLimit = 8_000;
const blankPlan: WeekPlanInput = { minimum: "", focusProjects: [], taskIds: [] };
function quarterForWeek(weekStart: string) {
  return `${weekStart.slice(0, 4)}-Q${Math.ceil(Number(weekStart.slice(5, 7)) / 3)}`;
}

function localDateKey() {
  const date = new Date();
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((n) => String(n).padStart(2, "0"))
    .join("-");
}
const dayAt = (key: string, offset: number) =>
  new Date(Date.parse(`${key}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);

type WeekEditPage = "edit" | "alignment";

function KeepWeekWorkspace({
  week,
  page,
  alignment,
  pausedAt,
  draft,
  categoryCount,
  step,
  projectFilter,
}: Omit<WeekWorkspace, "page" | "paused"> & {
  week: string;
  pausedAt: WeekEditPage | null;
  page: WeekWorkspace["page"] | "plan";
}) {
  useEffect(() => {
    writeWeekWorkspace(
      week,
      page === "plan" && !pausedAt
        ? null
        : {
            page: pausedAt ?? (page === "plan" ? "edit" : page),
            ...(pausedAt ? { paused: true } : {}),
            draft,
            step,
            projectFilter,
            projectIntentsStep: true,
            projectPages: true,
            categoryCount,
            alignment,
          },
    );
  }, [week, page, draft, categoryCount, step, projectFilter, alignment, pausedAt]);
  return null;
}

export function WeeklyWorkflow({
  weekStart,
  weekEnd,
  preview,
  planningAssistantTarget,
  onShowPlanningAssistant,
  onHideWeeklyPlanAgent,
  onGoalStepChange,
  onOpenProject,
  onViewTasks,
}: {
  weekStart: string;
  weekEnd: string;
  preview?: string | null;
  planningAssistantTarget?: HTMLElement | null;
  onShowPlanningAssistant?: () => void;
  onHideWeeklyPlanAgent?: () => void;
  onGoalStepChange?: (active: boolean) => void;
  onOpenProject?: (id: string) => void;
  onViewTasks?: (scope: ReviewTaskScope) => void;
}) {
  const minimumEditor = useRef<HTMLDivElement>(null);
  const [plan, setPlan] = useState<WeekPlanInput | null>(null);
  const [review, setReview] = useState<WeekReviewReport | null>(null);
  const [configured] = useState(readLifeCategories);
  const [workspace] = useState(() => readWeekWorkspace(weekStart, configured));
  const [draft, setDraft] = useState<WeekPlanInput>(workspace?.draft ?? blankPlan);
  const [prior, setPrior] = useState<WeekReviewReport | null>(null);
  const [page, setPage] = useState<"plan" | WeekWorkspace["page"]>(() => {
    if (workspace?.paused) return "plan";
    const saved = workspace?.page;
    if (saved !== "review" && weekEnd < localDateKey()) return "plan";
    return saved ?? "plan";
  });
  const [pausedAt, setPausedAt] = useState<WeekEditPage | null>(() => {
    return workspace?.paused && (workspace.page === "edit" || workspace.page === "alignment")
      ? workspace.page
      : null;
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [alignment, setAlignment] = useState(workspace?.alignment);
  const [checkingAlignment, setCheckingAlignment] = useState(false);
  const [checkingProjects, setCheckingProjects] = useState(false);
  const [projectSuggestions, setProjectSuggestions] = useState<
    { id: string; name: string; reason: string }[] | null
  >(null);
  const [error, setError] = useState("");
  const [step, setStep] = useState(workspace?.step ?? 0);
  const [projectFilter, setProjectFilter] = useState<ProjectFilter>(
    workspace?.projectFilter ?? { priority: "high" },
  );
  const hasProjectFilter = Boolean(
    projectFilter.search || projectFilter.status || projectFilter.priority,
  );
  const projectQuery = useProjects(
    page === "edit" && step === 1 && hasProjectFilter ? projectFilter : undefined,
  );
  const candidates = (projectQuery.data ?? [])
    .filter(({ id }) => !draft.focusProjects.some((project) => project.id === id))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  const { data: tasks } = useTasks({ status: ["active", "inprogress", "waiting"] });
  const updateTask = useUpdateTask();
  const previous = dayAt(weekStart, -7);
  const today = localDateKey();
  const ended = weekEnd < today;
  const screen = ended && page !== "review" ? "plan" : page;
  const firstCategory = draft.focusProjects.length + 2;
  // Retained notes from removed categories are not additional walkthrough steps.
  const categories = draft.lifeCategories?.slice(0, configured.length) ?? [];
  const retained = draft.lifeCategories?.slice(configured.length) ?? [];
  const oversized = draft.lifeCategories?.find(({ intent }) => intent.length > intentLimit);
  const lastStep = firstCategory + categories.length;
  const activeProject = draft.focusProjects[step - 2];
  const activeCategory = categories[step - firstCategory];
  // Context is optional, including when resuming without the project picker or review.
  const planningCategory = screen === "edit" && !!activeCategory;
  const quarter = quarterForWeek(weekStart);
  const { data: quarterPlan } = useQuery({
    queryKey: ["planning", "quarter", quarter],
    enabled: planningCategory,
    queryFn: async () => {
      const result = await window.todu.planning.getQuarter(quarter);
      return result.ok ? result.value : null;
    },
  });
  const { data: previousReview } = useQuery({
    queryKey: ["planning", "review", previous],
    enabled: planningCategory && !prior,
    queryFn: async () => {
      const result = await window.todu.planning.getWeekReview(previous);
      return result.ok ? result.value : null;
    },
  });
  const categoryGoal = quarterPlan?.goals.find(({ id }) => id === activeCategory?.id);
  const lastWeek = (prior ?? previousReview)?.categories.find(
    ({ id }) => id === activeCategory?.id,
  )?.summary;
  const activeTopic = activeProject ?? activeCategory;
  const topicId = activeCategory ? `category:${activeCategory.id}` : activeProject?.id;
  const categoryIntents = categories.flatMap(({ name, intent }) =>
    intent.trim() ? [{ name, intent: intent.slice(0, 1000) }] : [],
  );
  const projectIntents = draft.focusProjects.flatMap(({ name, intent }) =>
    intent?.trim() ? [{ name, intent: intent.slice(0, 1000) }] : [],
  );
  const assistantActive =
    !loading &&
    (screen === "edit" || screen === "alignment") &&
    (!!activeTopic || step === lastStep);
  const stepTitle =
    step === 0
      ? "Scheduled, due, and overdue"
      : step === 1
        ? "Choose Focus Projects"
        : activeProject
          ? `Focus Projects · ${activeProject.name}`
          : activeCategory
            ? `Life Categories · ${activeCategory.name}`
            : "Minimum Successful Week";
  const onWeekOverview = !loading && screen === "plan";
  useEffect(() => {
    if (onWeekOverview) onHideWeeklyPlanAgent?.();
    if (!assistantActive) return;
    onGoalStepChange?.(true);
    onShowPlanningAssistant?.();
    return () => onGoalStepChange?.(false);
  }, [
    assistantActive,
    onGoalStepChange,
    onShowPlanningAssistant,
    onWeekOverview,
    onHideWeeklyPlanAgent,
  ]);

  useEffect(() => {
    const api = window.todu.planning;
    if (!api.getWeekPlan || !api.getWeekReview) {
      setLoading(false);
      return;
    }
    let current = true;
    const restorePrior = workspace?.page === "prior";
    void Promise.all([
      api.getWeekPlan(weekStart),
      api.getWeekReview(weekStart),
      restorePrior ? api.getWeekReview(dayAt(weekStart, -7)) : null,
    ])
      .then(([stored, assessment, previousReview]) => {
        if (!current) return;
        if (!stored.ok || !assessment.ok) throw new Error("Couldn’t load this week.");
        setPlan(stored.value);
        setReview(assessment.value);
        if (restorePrior) {
          if (previousReview?.ok && previousReview.value) setPrior(previousReview.value);
          else setError("Last week’s review wasn’t saved. Retry or continue without it.");
        }
        if (!assessment.value)
          setPage((currentPage) => (currentPage === "review" ? "plan" : currentPage));
      })
      .catch(() => {
        if (current) setError("Couldn’t load this week.");
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [weekStart, workspace]);

  async function runReview(regenerate = false) {
    const pastWeek = regenerate && screen === "review";
    const target = pastWeek ? weekStart : previous;
    if (!pastWeek) setPage("prior");
    setError("");
    setBusy(true);
    try {
      const api = window.todu.planning;
      const stored = regenerate ? null : await api.getWeekReview(target);
      if (stored && !stored.ok) throw new Error("Couldn’t load the weekly review.");
      const report =
        stored?.value ?? (await api.generateWeekReview(target, readLifeCategories(), regenerate));
      if (pastWeek) setReview(report);
      else setPrior(report);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message.replace(/^Error invoking remote method '[^']+': Error: /, "")
          : "Couldn’t generate the weekly review.",
      );
    } finally {
      setBusy(false);
    }
  }

  function edit() {
    if (pausedAt) {
      setPage(pausedAt);
      setPausedAt(null);
      return;
    }
    setAlignment(undefined);
    setDraft(weekDraft(plan ?? blankPlan, configured));
    setStep(0);
    setPage("edit");
    setError("");
  }

  function reviseMinimum(minimum: string) {
    if (checkingAlignment || busy) return;
    if (screen === "alignment" && minimum !== draft.minimum) {
      setAlignment(undefined);
      setError("");
      setPage("edit");
    }
    setDraft((previous) => ({ ...previous, minimum }));
  }

  function addFocusProject({ id, name }: { id: string; name: string }) {
    setDraft((previous) =>
      previous.focusProjects.some((project) => project.id === id)
        ? previous
        : { ...previous, focusProjects: [...previous.focusProjects, { id, name }] },
    );
  }

  async function advance() {
    if (step !== 1 || projectSuggestions !== null) {
      if (step === 1) setProjectSuggestions(null);
      setStep(step + 1);
      return;
    }
    if (checkingProjects) return;
    setCheckingProjects(true);
    setError("");
    try {
      const [quarterResult, active] = await Promise.all([
        window.todu.planning.getQuarter(quarter),
        window.todu.project.list({ status: "active" }),
      ]);
      if (!quarterResult.ok || !active.ok)
        throw new Error("Couldn’t check for other Focus Projects.");
      const plan = quarterResult.value;
      if (plan) {
        const selected = new Set(draft.focusProjects.map(({ id }) => id));
        const activeById = new Map(
          active.value
            .filter(({ status }) => status === "active")
            .map((project) => [project.id, project]),
        );
        const suggestions = plan.focusProjects
          .filter(({ id }) => !selected.has(id) && activeById.has(id))
          .map(({ id, name }) => {
            const goal = plan.goals.find((item) => item.id === id && item.outcome.trim());
            const onPlate = (tasks ?? []).some(
              (task) =>
                task.projectId === id &&
                ((task.dueDate && task.dueDate <= weekEnd) ||
                  (task.scheduledDate && task.scheduledDate <= weekEnd)),
            );
            return {
              id,
              name: activeById.get(id)?.name ?? name,
              reason: onPlate
                ? "Quarterly Focus Project with work already due or scheduled."
                : goal
                  ? "Quarterly Focus Project with a saved goal."
                  : "One of your quarterly Focus Projects.",
              rank: Number(onPlate) * 2 + Number(Boolean(goal)),
            };
          })
          .sort((a, b) => b.rank - a.rank)
          .slice(0, 3);
        if (suggestions.length) {
          setProjectSuggestions(suggestions);
          return;
        }
      }
      setStep(2);
    } catch {
      setError("Couldn’t check for other Focus Projects. You can continue with your choices.");
      setProjectSuggestions([]);
    } finally {
      setCheckingProjects(false);
    }
  }

  async function checkAlignment() {
    if (checkingAlignment || weekEnd < localDateKey()) return;
    setPage("alignment");
    setAlignment(undefined);
    setCheckingAlignment(true);
    setError("");
    try {
      const result = await window.todu.planning.getQuarter(quarter);
      if (!result.ok) throw new Error("Couldn’t load the quarterly goals.");
      const goals = result.value?.goals.filter(({ outcome }) => outcome.trim()) ?? [];
      if (!goals.length) {
        setAlignment({ markdown: `There are no saved goals for ${quarter} to compare against.` });
        return;
      }
      const reply = await window.todu.planning.goalChat(
        {
          mode: "weekly-minimum",
          weekStart,
          weekEnd,
          section: "Quarterly goal check",
          draft: draft.minimum,
          focusProjects: draft.focusProjects.map(({ name }) => name),
          projectIntents,
          categoryIntents,
          commitments: [...new Set([...deadlineTasks, ...scheduledTasks])]
            .slice(0, 30)
            .map(({ title, dueDate, scheduledDate }) => ({
              title: title.slice(0, 160),
              dueDate,
              scheduledDate,
            })),
          alignment: {
            quarter,
            targets: [
              ...draft.focusProjects.map(({ id, name }) => ({ id, name })),
              ...categories.map(({ id, name }) => ({ id: `category:${id}`, name })),
            ],
            goals: goals.map((goal) => ({
              ...goal,
              outcome: goal.outcome.slice(0, 900),
              success: goal.success.slice(0, 500),
            })),
          },
          messages: [
            {
              role: "user",
              text: "Compare this whole weekly plan with the supplied quarterly goals. Briefly say what it supports. If a gap matters this week, return at most two optional adjustments with exact target IDs and ready-to-insert text. Don’t rewrite the plan.",
            },
          ],
        },
        crypto.randomUUID(),
      );
      if (!reply?.reply.trim()) throw new Error("No alignment feedback was returned.");
      setAlignment({ markdown: reply.reply, adjustments: reply.adjustments });
    } catch {
      setError(
        "Couldn’t check this plan against the quarterly goals. You can retry or save it as written.",
      );
    } finally {
      setCheckingAlignment(false);
    }
  }

  function topic(target: string) {
    return (
      categories.find(({ id }) => `category:${id}` === target) ??
      draft.focusProjects.find(({ id }) => id === target)
    );
  }

  function updateIntent(target: string, update: (value: string) => string) {
    setDraft((previous) => {
      if (target === "minimum") return { ...previous, minimum: update(previous.minimum) };
      if (target.startsWith("category:")) {
        return {
          ...previous,
          lifeCategories: previous.lifeCategories?.map((item) =>
            `category:${item.id}` === target ? { ...item, intent: update(item.intent) } : item,
          ),
        };
      }
      return {
        ...previous,
        focusProjects: previous.focusProjects.map((item) =>
          item.id === target ? { ...item, intent: update(item.intent ?? "") } : item,
        ),
      };
    });
  }

  function hasAdjustment({ target, text }: WeeklyPlanAdjustment) {
    const field = target === "minimum" ? draft.minimum : topic(target)?.intent;
    return (field ?? "").split(/\n{2,}/).some((part) => part.trim() === text);
  }

  function addAdjustment({ target, text }: WeeklyPlanAdjustment) {
    updateIntent(target, (value) =>
      value.split(/\n{2,}/).some((part) => part.trim() === text)
        ? value
        : [value.trimEnd(), text].filter(Boolean).join("\n\n"),
    );
  }

  async function save() {
    if (weekEnd < localDateKey()) return;
    setBusy(true);
    setError("");
    try {
      const result = await window.todu.planning.saveWeekPlan(weekStart, draft);
      if (!result.ok) {
        throw new Error(
          result.error.type === "storage"
            ? result.error.message
            : "Couldn’t save the weekly plan. Your draft is still here.",
        );
      }
      setPlan(draft);
      setPage("plan");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn’t finish planning.");
    } finally {
      setBusy(false);
    }
  }

  if (!window.todu.planning.getWeekPlan) return null;
  if (loading) return <p role="status">Loading week…</p>;
  const assessment = screen === "review" ? review : prior;
  const reportWeek = screen === "review" ? weekStart : previous;
  const scheduledTasks = (tasks ?? []).filter(
    (task) => task.scheduledDate && task.scheduledDate <= weekEnd,
  );
  const deadlineTasks = (tasks ?? [])
    .filter((task) => task.dueDate && task.dueDate <= weekEnd)
    .sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""));

  async function changeSchedule(id: TaskId, scheduledDate: string | null) {
    setError("");
    try {
      await updateTask.mutateAsync({ id, input: { scheduledDate } });
      if (!scheduledDate || scheduledDate > weekEnd) {
        setDraft((previous) => ({
          ...previous,
          taskIds: previous.taskIds.filter((taskId) => taskId !== id),
        }));
      }
    } catch {
      setError("Couldn’t update the scheduled date. Try again.");
    }
  }

  return (
    <section className="review-preflight weekly-workflow" aria-label="Weekly planning and review">
      <KeepWeekWorkspace
        week={weekStart}
        page={screen}
        draft={draft}
        categoryCount={configured.length}
        step={step}
        projectFilter={projectFilter}
        alignment={alignment}
        pausedAt={pausedAt}
      />
      {review && (screen === "plan" || screen === "review") && (
        <PlanReviewTabs label="Week view" value={screen} onChange={setPage} />
      )}
      {screen === "plan" && (
        <>
          <h3>Week plan</h3>
          {plan ? (
            <>
              <h4>Minimum Successful Week</h4>
              <MarkdownEditor value={plan.minimum} editable={false} />
              <h4>Focus Projects</h4>
              {plan.focusProjects.length ? (
                <ul>
                  {plan.focusProjects.map((project) => (
                    <li key={project.id}>
                      <strong>{project.name}</strong>
                      {project.intent?.trim() && (
                        <MarkdownEditor value={project.intent} editable={false} />
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No Focus Projects selected.</p>
              )}
              {plan.lifeCategories && (
                <>
                  <h4>Life Categories</h4>
                  <ul>
                    {plan.lifeCategories.map(({ id, name, intent }) => (
                      <li key={id}>
                        <strong>{name}</strong>
                        {intent.trim() ? (
                          <MarkdownEditor value={intent} editable={false} />
                        ) : (
                          " — No intention set"
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {plan.taskIds.length > 0 && <p>{plan.taskIds.length} selected tasks</p>}
            </>
          ) : preview ? (
            <MarkdownEditor value={preview} editable={false} />
          ) : (
            <p>No weekly plan yet.</p>
          )}
          {!ended && (
            <div className="quarter-suggestion-actions">
              {plan ? (
                <button type="button" className="btn btn-secondary" onClick={edit}>
                  {pausedAt ? "Resume editing" : "Edit week plan"}
                </button>
              ) : (
                <button type="button" className="btn btn-primary" onClick={() => void runReview()}>
                  Start planning
                </button>
              )}
            </div>
          )}
        </>
      )}
      {(screen === "prior" || screen === "review") && (
        <>
          <h3>{screen === "prior" ? "Last week’s review" : "Weekly review"}</h3>
          {busy && (
            <p className="quarter-review-progress" role="status">
              <span className="quarter-review-spinner" aria-hidden="true" /> Generating review…
            </p>
          )}
          {assessment && (
            <WeeklyReviewReport
              report={assessment}
              weekStart={reportWeek}
              weekEnd={dayAt(reportWeek, 6)}
              busy={busy}
              onRegenerate={() => void runReview(true)}
              onOpenProject={onOpenProject}
              onViewTasks={onViewTasks}
            />
          )}
          {!busy && screen === "prior" && (
            <div className="quarter-suggestion-actions">
              {error && !assessment && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void runReview()}
                >
                  Retry review
                </button>
              )}
              <button type="button" className="btn btn-primary" onClick={edit}>
                {assessment ? "Continue planning" : "Plan without the review"}
              </button>
            </div>
          )}
        </>
      )}
      {(screen === "edit" || screen === "alignment") && (
        <>
          <div className="quarter-walkthrough-header">
            <p className="review-preflight-kicker">Plan the week</p>
            {plan && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy || checkingAlignment || checkingProjects || updateTask.isPending}
                onClick={() => {
                  setPausedAt(screen);
                  setError("");
                  setPage("plan");
                }}
              >
                Back to week plan
              </button>
            )}
          </div>
          <div className="quarter-walkthrough-header">
            <h3 aria-live="polite">{stepTitle}</h3>
            {step > 0 && (
              <span className="quarter-step-label">
                {step} of {lastStep}
              </span>
            )}
          </div>
          {step === 0 && (
            <>
              <section aria-label="Due and overdue">
                <h5>Due and overdue</h5>
                {deadlineTasks.length ? (
                  <ul>
                    {deadlineTasks.map((task) => (
                      <li key={task.id}>
                        {task.title} ·{" "}
                        {task.dueDate && task.dueDate < today ? "Overdue since" : "Due"}{" "}
                        {task.dueDate}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>No deadlines by the end of this week.</p>
                )}
              </section>
              <section aria-label="Scheduled work">
                <h5>Scheduled work</h5>
                <p>Move work to another day or remove its scheduled date.</p>
                {scheduledTasks.length ? (
                  <ul>
                    {scheduledTasks.map((task) => (
                      <li key={task.id}>
                        {task.title}
                        {task.scheduledDate &&
                          ` · ${task.scheduledDate < weekStart ? "Carryover from" : "Scheduled"} ${task.scheduledDate}`}
                        <div className="quarter-suggestion-actions">
                          <label>
                            Schedule date
                            <input
                              type="date"
                              className="input"
                              aria-label={`Schedule date for ${task.title}`}
                              disabled={updateTask.isPending}
                              value={task.scheduledDate?.slice(0, 10) ?? ""}
                              onChange={(event) => {
                                if (event.target.value)
                                  void changeSchedule(task.id, event.target.value);
                              }}
                            />
                          </label>
                          {task.scheduledDate && (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              aria-label={`Unschedule ${task.title}`}
                              disabled={updateTask.isPending}
                              onClick={() => void changeSchedule(task.id, null)}
                            >
                              Unschedule
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>No scheduled tasks found for this week.</p>
                )}
              </section>
            </>
          )}
          {step === 1 && (
            <>
              <p>
                Choose which projects deserve attention this week. This doesn’t change their
                priority.
              </p>
              <FocusProjectPicker
                projectFilter={projectFilter}
                setProjectFilter={setProjectFilter}
                selectedProjects={draft.focusProjects}
                candidates={candidates}
                hasProjectFilter={hasProjectFilter}
                isProjectSearchLoading={projectQuery.isLoading}
                isProjectSearchError={projectQuery.isError}
                onAdd={addFocusProject}
                onRemove={(id) =>
                  setDraft((previous) => ({
                    ...previous,
                    focusProjects: previous.focusProjects.filter((project) => project.id !== id),
                  }))
                }
              />
              {checkingProjects && <p role="status">Checking quarterly Focus Projects…</p>}
              {!!projectSuggestions?.length && (
                <section className="quarter-suggestion" aria-label="Suggested Focus Projects">
                  <h4>Other projects to consider</h4>
                  <p>Only add one if it fits this week.</p>
                  <ul className="quarter-picker-list">
                    {projectSuggestions.map((project) => {
                      const added = draft.focusProjects.some(({ id }) => id === project.id);
                      return (
                        <li key={project.id}>
                          <div>
                            <strong>{project.name}</strong>
                            <p>{project.reason}</p>
                          </div>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={added}
                            onClick={() => addFocusProject(project)}
                          >
                            {added ? `Added ${project.name}` : `Add ${project.name} to this week`}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
            </>
          )}
          {activeTopic && topicId && (
            <div
              key={topicId}
              className="quarter-note"
              role="group"
              aria-label={`This week for ${activeTopic.name}`}
            >
              {activeCategory ? (
                <>
                  {categoryGoal && (
                    <div>
                      <strong>Quarterly goal</strong>
                      <MarkdownEditor value={categoryGoal.outcome} editable={false} />
                    </div>
                  )}
                  {lastWeek && (
                    <div>
                      <strong>Last week</strong>
                      <MarkdownEditor value={lastWeek} editable={false} />
                    </div>
                  )}
                  <strong>What deserves your attention in {activeCategory.name} this week?</strong>
                  <p>Leave this blank if nothing needs attention this week.</p>
                </>
              ) : (
                <strong>What do you want to accomplish on this project this week?</strong>
              )}
              <MarkdownEditor
                value={activeTopic.intent ?? ""}
                placeholder={
                  activeCategory
                    ? "What would you like to do or maintain?"
                    : "What would you like to get done or move forward?"
                }
                onChange={(intent) => updateIntent(topicId, () => intent)}
              />
              {activeCategory && activeCategory.intent.length > intentLimit && (
                <p role="alert">Shorten this intention to 8,000 characters or fewer.</p>
              )}
            </div>
          )}
          {step === lastStep && (
            <div
              ref={minimumEditor}
              className="quarter-note"
              role="group"
              aria-label="Minimum Successful Week"
            >
              <MarkdownEditor
                value={draft.minimum}
                editable={!busy && !checkingAlignment}
                onChange={reviseMinimum}
                placeholder="Of what you’ve planned, what has to happen for this week to count as a success?"
              />
            </div>
          )}
          {step === lastStep &&
            retained.map(({ id, name, intent }) => (
              <div
                key={id}
                className="quarter-note"
                role="group"
                aria-label={`Retained intention for ${name}`}
              >
                <strong>{name} · Removed from Settings</strong>
                <MarkdownEditor
                  value={intent}
                  editable={!busy && !checkingAlignment}
                  onChange={(value) => updateIntent(`category:${id}`, () => value)}
                />
              </div>
            ))}
          {step === lastStep && oversized && (
            <p role="alert">
              Shorten the intention for {oversized.name} to 8,000 characters or fewer.{" "}
              {categories.includes(oversized) && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setStep(firstCategory + categories.indexOf(oversized));
                    setAlignment(undefined);
                    setPage("edit");
                  }}
                >
                  Edit {oversized.name}
                </button>
              )}
            </p>
          )}
          {assistantActive &&
            planningAssistantTarget &&
            createPortal(
              <GoalPlanningChat
                key={topicId ?? "weekly-minimum"}
                context={{
                  mode: "weekly-minimum",
                  weekStart,
                  weekEnd,
                  section: activeTopic?.name ?? "Minimum Successful Week",
                  draft: activeTopic ? (activeTopic.intent ?? "") : draft.minimum,
                  activeCategory: activeCategory
                    ? {
                        name: activeCategory.name,
                        quarterlyGoal: categoryGoal?.outcome.slice(0, 1000),
                        lastWeek: lastWeek?.slice(0, 1500),
                      }
                    : undefined,
                  activeProject: activeProject
                    ? {
                        name: activeProject.name,
                        description: projectQuery.data
                          ?.find(({ id }) => id === activeProject.id)
                          ?.description?.slice(0, 1000),
                      }
                    : undefined,
                  focusProjects: draft.focusProjects.map(({ name }) => name),
                  projectIntents,
                  categoryIntents,
                  commitments: [...new Set([...deadlineTasks, ...scheduledTasks])]
                    .filter((task) => !activeProject || task.projectId === activeProject.id)
                    .slice(0, 40)
                    .map(({ title, dueDate, scheduledDate }) => ({
                      title: title.slice(0, 240),
                      dueDate,
                      scheduledDate,
                    })),
                }}
                onUse={(field, value) => {
                  if (field !== "outcome") return;
                  if (topicId) updateIntent(topicId, () => value);
                  else reviseMinimum(value);
                }}
              />,
              planningAssistantTarget,
            )}
          {screen === "alignment" && (
            <section aria-label="Quarterly goal check">
              <h4>Quarterly goal check</h4>
              {checkingAlignment && (
                <p className="quarter-review-progress" role="status">
                  <span className="quarter-review-spinner" aria-hidden="true" />
                  Checking this week’s plan against your quarterly goals…
                </p>
              )}
              {alignment && <MarkdownEditor value={alignment.markdown} editable={false} />}
              {alignment?.adjustments?.map((adjustment) => {
                const name =
                  adjustment.target === "minimum"
                    ? "Minimum Successful Week"
                    : topic(adjustment.target)?.name;
                if (!name) return null;
                const added = hasAdjustment(adjustment);
                return (
                  <article
                    className="quarter-suggestion"
                    key={JSON.stringify([adjustment.target, adjustment.text])}
                  >
                    <strong>{name}</strong>
                    <p>{adjustment.text}</p>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={added || busy}
                      onClick={() => addAdjustment(adjustment)}
                    >
                      {added ? `Added to ${name}` : `Add to ${name}`}
                    </button>
                  </article>
                );
              })}
            </section>
          )}
          <div className="quarter-walkthrough-nav">
            {step > 0 && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy || checkingProjects || checkingAlignment}
                onClick={() => {
                  if (step === 1) setProjectSuggestions(null);
                  if (screen === "alignment") {
                    setAlignment(undefined);
                    setError("");
                    setPage("edit");
                  }
                  setStep(step - 1);
                }}
              >
                Back
              </button>
            )}
            {screen === "alignment" ? (
              <>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy || checkingAlignment}
                  onClick={() =>
                    minimumEditor.current
                      ?.querySelector<HTMLElement>('[contenteditable="true"]')
                      ?.focus()
                  }
                >
                  Revise plan
                </button>
                {!checkingAlignment && !alignment && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={busy}
                    onClick={() => void checkAlignment()}
                  >
                    Retry check
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy || checkingAlignment || !!oversized}
                  onClick={() => void save()}
                >
                  {busy
                    ? "Saving…"
                    : alignment?.adjustments?.some(hasAdjustment)
                      ? "Save updated plan"
                      : alignment?.adjustments?.length
                        ? "Save without changes"
                        : "Save week plan"}
                </button>
              </>
            ) : step < lastStep ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={
                  updateTask.isPending ||
                  checkingProjects ||
                  (activeCategory?.intent.length ?? 0) > intentLimit
                }
                onClick={() => void advance()}
              >
                {step === 1 && projectSuggestions !== null ? "Continue planning" : "Next"}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || !!oversized}
                onClick={() => void checkAlignment()}
              >
                Finish week plan
              </button>
            )}
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
