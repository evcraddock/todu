import type { QuarterPlanInput, QuarterReviewInput } from "@todu/core";
import type { TaskStatus } from "@todu/core/browser";
import { useEffect, useState } from "react";
import { MarkdownEditor } from "../components/MarkdownEditor.js";
import { useProjects, useTasks } from "../hooks/useTodu.js";
import { matchesReviewWeek } from "../lib/review-period-tasks.js";
import type {
  FocusProjectReviewPreview,
  MinimumWeekOutcome,
  ReviewTaskScope,
  WeeklyPlanPreview,
} from "../types/window.js";

const periods = ["Day", "Week", "Quarter", "Year"] as const;
type Period = (typeof periods)[number];

function quarterPeriodKey(date: Date): string {
  return `${date.getFullYear()}-Q${Math.floor(date.getMonth() / 3) + 1}`;
}

function move(period: Period, date: Date, step: number): Date {
  const y = date.getFullYear();
  const m = date.getMonth();
  const d = date.getDate();
  switch (period) {
    case "Day":
      return new Date(y, m, d + step);
    case "Week":
      return new Date(y, m, d + 7 * step);
    case "Quarter":
      return new Date(y, Math.floor(m / 3) * 3 + 3 * step, 1);
    case "Year":
      return new Date(y + step, 0, 1);
  }
}

function dateKey(date: Date): string {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
}

function describePeriod(period: Period, date: Date): string {
  const y = date.getFullYear();
  const m = date.getMonth();
  const d = date.getDate();
  const full = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  if (period === "Day") return full.format(date);
  if (period === "Year") return String(y);
  if (period === "Quarter") {
    const quarter = Math.floor(m / 3);
    const first = new Date(y, quarter * 3, 1);
    const last = new Date(y, quarter * 3 + 3, 0);
    return `Q${quarter + 1} · ${full.formatRange(first, last)}`;
  }
  const sunday = d - date.getDay();
  return full.formatRange(new Date(y, m, sunday), new Date(y, m, sunday + 6));
}

function SavedPlan({ markdown }: { markdown: string }) {
  const table = /^\|[^\n]*\n\|[\s:|-]+\n(?:^\|[^\n]*(?:\n|$))+/m.exec(markdown);
  if (!table) return <MarkdownEditor value={markdown} editable={false} />;
  const before = markdown.slice(0, table.index);
  const after = markdown.slice(table.index + table[0].length);
  const rows = table[0].trimEnd().split("\n").slice(2);

  return (
    <>
      <MarkdownEditor value={before} editable={false} />
      <ul className="review-carryovers" aria-label="Carryover tasks">
        {rows.map((row) => {
          const [project, task, scheduled, status] = row
            .trim()
            .slice(1, -1)
            .split("|")
            .map((cell) => cell.trim().replaceAll("`", ""));
          return (
            <li key={row}>
              <strong>{task}</strong>
              <span>{[project, scheduled, status].filter(Boolean).join(" · ")}</span>
            </li>
          );
        })}
      </ul>
      {after.trim() && <MarkdownEditor value={after} editable={false} />}
    </>
  );
}

const statusLabels: Record<TaskStatus, string> = {
  active: "Active",
  inprogress: "In progress",
  waiting: "Waiting",
  done: "Done",
  canceled: "Canceled",
};

const sampleScheduledTasks: Record<string, { title: string; day: string; status: TaskStatus }[]> = {
  "mustang-news": [
    { title: "Draft a weekend events roundup", day: "Mon, Dec 14", status: "done" },
    { title: "Review the next newsletter layout", day: "Thu, Dec 17", status: "waiting" },
  ],
  rott: [
    {
      title: "Try the publishing flow with a sample post",
      day: "Wed, Dec 16",
      status: "inprogress",
    },
  ],
  slugkit: [{ title: "Write a setup checklist", day: "Fri, Dec 18", status: "active" }],
  todu: [{ title: "Sketch the weekly plan screen", day: "Sat, Dec 19", status: "canceled" }],
};

const outcomeLabels: Record<MinimumWeekOutcome["status"], string> = {
  met: "Met",
  partial: "Partially met",
  unverified: "Not verified",
  "not-met": "Not met",
};

function MinimumWeek({
  markdown,
  outcomes,
}: {
  markdown: string;
  outcomes?: WeeklyPlanPreview["minimumOutcomes"];
}) {
  const goals = markdown ? markdown.split(/\n(?=- \*\*)/) : [];
  const rows = goals.map((goal) => {
    const title = /^- \*\*(.+?):\*\*/.exec(goal)?.[1] ?? "";
    return { goal, outcome: outcomes?.[title] };
  });
  const reviewed = rows.length > 0 && rows.some(({ outcome }) => outcome);
  const met = rows.filter(({ outcome }) => outcome?.status === "met").length;

  return (
    <section className="review-preflight" aria-label="Minimum Successful Week">
      <div className="minimum-week-heading">
        <h3>Minimum Successful Week</h3>
        {reviewed && (
          <span
            className="minimum-week-result"
            data-outcome={met === rows.length ? "met" : "not-met"}
          >
            {met === rows.length ? "Minimum met" : "Minimum not met"} · {met} of {rows.length}{" "}
            confirmed
          </span>
        )}
      </div>
      {reviewed ? (
        <div className="minimum-week-goals">
          {rows.map(({ goal, outcome }) => (
            <div className="minimum-week-goal" key={goal}>
              <MarkdownEditor value={goal.replace(/^- /, "")} editable={false} />
              <div className="minimum-week-outcome">
                <strong data-outcome={outcome?.status}>
                  {outcome ? outcomeLabels[outcome.status] : "Not verified"}
                </strong>
                {outcome?.detail && <p>{outcome.detail}</p>}
              </div>
            </div>
          ))}
        </div>
      ) : markdown ? (
        <MarkdownEditor value={markdown} editable={false} />
      ) : (
        <p>Not set.</p>
      )}
    </section>
  );
}

function ProjectReviews({
  reviews,
  other = false,
  otherProjectProgress,
  periodLabel,
  weekStart,
  weekEnd,
  onOpenProject,
  onViewTasks,
}: {
  reviews: FocusProjectReviewPreview[];
  other?: boolean;
  otherProjectProgress?: Record<string, string>;
  periodLabel: string;
  weekStart: string;
  weekEnd: string;
  onOpenProject?: (projectId: string) => void;
  onViewTasks?: (scope: ReviewTaskScope) => void;
}) {
  const { data: projects, isLoading } = useProjects();
  const { data: tasks, isLoading: tasksLoading } = useTasks();
  if (isLoading || tasksLoading) return other ? null : <p>Loading focus projects…</p>;
  const counts = new Map<string, number>();
  for (const task of tasks ?? []) {
    if (matchesReviewWeek(task, weekStart, weekEnd)) {
      counts.set(task.projectId, (counts.get(task.projectId) ?? 0) + 1);
    }
  }
  const focusIds = new Set(reviews.map(({ projectId }) => projectId));
  const entries = other
    ? (projects ?? []).flatMap((project) => {
        const count = counts.get(project.id);
        return count && !focusIds.has(project.id)
          ? [
              {
                project,
                count,
                summary: otherProjectProgress?.[project.id] ?? "No summary added yet.",
              },
            ]
          : [];
      })
    : reviews.flatMap(({ projectId, summary }) => {
        const project = projects?.find((item) => item.id === projectId);
        return project ? [{ project, count: counts.get(project.id) ?? 0, summary }] : [];
      });
  if (entries.length === 0) return other ? null : <p>No demo focus projects found.</p>;

  const listing = (
    <>
      {!other && (
        <p className="review-preflight-kicker">
          Sample review · Tasks scheduled or closed during this week
        </p>
      )}
      <ul className="review-carryovers plan-linked-projects">
        {entries.map(({ summary, project, count }) => (
          <li key={project.id}>
            <div className="plan-project-heading">
              <button
                type="button"
                className="plan-project-link"
                onClick={() => onOpenProject?.(project.id)}
              >
                {project.name}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                aria-label={`View ${count} review tasks for ${project.name}`}
                onClick={() =>
                  onViewTasks?.({
                    projectId: project.id,
                    projectName: project.name,
                    periodLabel,
                    weekStart,
                    weekEnd,
                  })
                }
              >
                View {count} {count === 1 ? "task" : "tasks"}
              </button>
            </div>
            <p className="plan-project-progress">{summary}</p>
          </li>
        ))}
      </ul>
    </>
  );
  return other ? (
    <section className="review-preflight" aria-label="Other Projects Worked On">
      <h3>Other Projects Worked On</h3>
      {listing}
    </section>
  ) : (
    listing
  );
}

function WeeklyPlanSummary({
  markdown,
  reviewed,
  projectProgress,
  minimumOutcomes,
  journalHighlights,
  focusProjectReviews,
  otherProjectProgress,
  periodLabel,
  weekStart,
  weekEnd,
  onOpenProject,
  onViewTasks,
}: {
  markdown: string;
  reviewed: boolean;
  projectProgress?: Record<string, string>;
  minimumOutcomes?: WeeklyPlanPreview["minimumOutcomes"];
  journalHighlights?: string;
  focusProjectReviews?: FocusProjectReviewPreview[];
  otherProjectProgress?: Record<string, string>;
  periodLabel: string;
  weekStart: string;
  weekEnd: string;
  onOpenProject?: (projectId: string) => void;
  onViewTasks?: (scope: ReviewTaskScope) => void;
}) {
  function section(title: string) {
    return markdown.split(`## ${title}\n`)[1]?.split(/^## /m)[0].trim() ?? "";
  }
  const minimum = section("Minimum Successful Week");
  const focus = section("Focus and existing scheduled work").split("\n\n")[0] ?? "";
  const focusProjects = focus.split("The deployment stays under")[0];
  const projects = Array.from(focusProjects.matchAll(/`([^`]+)`/g), (match) => match[1]);

  return (
    <>
      <MinimumWeek markdown={minimum} outcomes={reviewed ? minimumOutcomes : undefined} />
      {journalHighlights && (
        <section className="review-preflight" aria-label="Journal Highlights">
          <h3>Journal Highlights</h3>
          <MarkdownEditor value={journalHighlights} editable={false} />
        </section>
      )}
      <section className="review-preflight" aria-label="Focus Projects">
        <h3>Focus Projects</h3>
        {focusProjectReviews ? (
          <ProjectReviews
            reviews={focusProjectReviews}
            periodLabel={periodLabel}
            weekStart={weekStart}
            weekEnd={weekEnd}
            onOpenProject={onOpenProject}
            onViewTasks={onViewTasks}
          />
        ) : (
          <>
            <p className="review-preflight-kicker">Sample scheduled tasks</p>
            {projects.length ? (
              <div className="plan-task-table" data-reviewed={reviewed}>
                <div className="plan-task-columns home-task-column-headings">
                  <span>Task</span>
                  <span>Scheduled</span>
                  {reviewed && <span>Status</span>}
                </div>
                <ul className="review-carryovers">
                  {projects.map((project) => {
                    const tasks = sampleScheduledTasks[project] ?? [];
                    return (
                      <li key={project}>
                        {tasks.length ? (
                          <details open>
                            <summary>
                              <strong>{project}</strong>
                            </summary>
                            <ul
                              className="plan-scheduled-tasks"
                              aria-label={`Sample scheduled tasks for ${project}`}
                            >
                              {tasks.map((task) => (
                                <li className="plan-task-columns" key={task.title}>
                                  <span>{task.title}</span>
                                  <time className="home-task-due">{task.day}</time>
                                  {reviewed && (
                                    <span className="plan-task-outcome" data-status={task.status}>
                                      {statusLabels[task.status]}
                                    </span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </details>
                        ) : (
                          <strong>{project}</strong>
                        )}
                        {reviewed && projectProgress && (
                          <p className="plan-project-progress">
                            {projectProgress[project] ?? "No progress noted in this review."}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : (
              <p>No focus projects selected.</p>
            )}
          </>
        )}
      </section>
      {reviewed && focusProjectReviews && (
        <ProjectReviews
          other
          reviews={focusProjectReviews}
          otherProjectProgress={otherProjectProgress}
          periodLabel={periodLabel}
          weekStart={weekStart}
          weekEnd={weekEnd}
          onOpenProject={onOpenProject}
          onViewTasks={onViewTasks}
        />
      )}
    </>
  );
}

const quarterPrompts = ["What went well?", "What could improve?"] as const;

const quarterSectionCopy: Record<
  string,
  readonly [{ guidance: string; placeholder: string }, { guidance: string; placeholder: string }]
> = {
  project: [
    {
      guidance:
        "Name a deliverable, milestone, or decision that moved this project forward. Note what helped so you can repeat it on the next milestone.",
      placeholder: "What shipped or moved forward? What made the difference?",
    },
    {
      guidance:
        "Point to a blocker, delay, or choice that cost this project momentum. Name one change you’d try before the next milestone.",
      placeholder: "What got stuck? What would you change about the approach?",
    },
  ],
  music: [
    {
      guidance:
        "Recall something you practiced, played, recorded, or enjoyed. Notice what made it easy to make time for music.",
      placeholder: "A piece you learned, a recording you made, or a session you enjoyed…",
    },
    {
      guidance:
        "Think about what kept you from playing or enjoying music as much as you wanted. A smaller practice routine or a different project might fit better.",
      placeholder: "What made it hard to play? What would make it easier?",
    },
  ],
  family: [
    {
      guidance:
        "Pick a moment when you felt connected or showed up for someone. Notice what made that time together work.",
      placeholder: "A regular dinner, an outing, or a conversation that stuck with you…",
    },
    {
      guidance:
        "Think of a time when schedules, stress, or assumptions made it harder to connect. What could you make time for or talk about sooner?",
      placeholder: "What would you protect time for or handle differently?",
    },
  ],
  work: [
    {
      guidance:
        "Think beyond individual projects: where did you have an impact, earn trust, or do work you’d like more of? That points to the kind of work worth pursuing.",
      placeholder: "A useful contribution, good feedback, or a role you enjoyed…",
    },
    {
      guidance:
        "Look for a pattern in your workload, communication, or career direction. Name one thing you could clarify, delegate, or ask for next quarter.",
      placeholder: "What made work harder than it needed to be?",
    },
  ],
  education: [
    {
      guidance:
        "Name something you learned and where you actually used it. That helps you tell which learning was worth the time.",
      placeholder: "A skill, course, or idea you put into practice…",
    },
    {
      guidance:
        "Pick a skill or topic you wanted to learn but didn’t make time for. Decide whether it still matters and what a smaller next step could be.",
      placeholder: "Where did you get stuck, and what could you try next?",
    },
  ],
  health: [
    {
      guidance:
        "Think about a habit that helped you feel better or have more energy. Notice what made it easy to stick with.",
      placeholder: "A routine for movement, sleep, meals, or recovery that helped…",
    },
    {
      guidance:
        "Think about a routine that was hard to sustain and what got in the way. Pick one practical adjustment rather than trying to change everything.",
      placeholder: "What could make a healthy routine easier to keep?",
    },
  ],
  finance: [
    {
      guidance:
        "Name a money habit or decision that gave you more control or clarity. Note what made it work so you can keep doing it.",
      placeholder: "A budget you stuck with, savings progress, or a useful review…",
    },
    {
      guidance:
        "Look for a recurring surprise or a part of your finances you couldn’t see clearly. Choose one adjustment that would give you better visibility or control.",
      placeholder: "What spending, bill, or tracking issue would you address?",
    },
  ],
};

const sampleQuarterProjectPerspectives = [
  "The small pilot gave you something concrete to share early. The task notes point to the handoff, not the build, as the main delay. Next quarter, name an owner before the next milestone.",
  "The weekly notes show steady progress once the work was split into smaller milestones. The remaining items depended on one unresolved decision. Make that decision the first goal rather than carrying the whole list forward.",
  "The journal shows the project moved most when it had a protected block of time. Several loosely scheduled tasks slipped. Pick one deliverable next quarter and give it a regular slot.",
];

const sampleQuarterProjectTakeaways = [
  "Keep the next milestone small enough to share early, and decide who owns the handoff.",
  "Resolve the decision blocking progress before carrying more work into the quarter.",
  "Pick one deliverable worth protecting regular time for.",
];

const sampleQuarterTopicTakeaways: Record<string, string> = {
  music: "Make short practice sessions easy to start instead of waiting for a free evening.",
  family: "Make room for time together without tying it to a particular outing.",
  work: "Write down the options before a decision rather than adding another meeting.",
  education: "Use a real problem to decide what to learn next.",
  health: "Build on the routine that held up even during busy weeks.",
  finance: "Keep the weekly spending check so you have time to act before month-end.",
};

const quarterTopics = ["Music", "Family", "Work", "Education", "Health", "Finance"] as const;

type QuarterReviewScreen =
  | "intro"
  | "menu"
  | "went-well"
  | "improve"
  | "goals"
  | "planning"
  | "plan"
  | "ai"
  | "review-notes"
  | "unplanned";

function SavedReviewNotes({ review }: { review: QuarterReviewInput }) {
  return (
    <>
      <h4>Overall impression</h4>
      {review.impression.trim() ? (
        <MarkdownEditor value={review.impression} editable={false} />
      ) : (
        <p>No impression recorded.</p>
      )}
      {(["wentWell", "couldImprove"] as const).map((kind) => (
        <section key={kind}>
          <h4>{kind === "wentWell" ? "What went well" : "What could improve"}</h4>
          {review.sections.some((section) => section[kind].trim()) ? (
            review.sections
              .filter((section) => section[kind].trim())
              .map((section) => (
                <div className="quarter-goal" key={section.id}>
                  <strong>{section.name}</strong>
                  <MarkdownEditor value={section[kind]} editable={false} />
                </div>
              ))
          ) : (
            <p>No notes recorded.</p>
          )}
        </section>
      ))}
    </>
  );
}

function QuarterPreview({
  quarterKey,
  canReview,
  previousQuarter,
  previousQuarterKey,
}: {
  quarterKey: string;
  canReview: boolean;
  previousQuarter: string;
  previousQuarterKey: string;
}) {
  const [screen, setScreen] = useState<QuarterReviewScreen>("unplanned");
  const [step, setStep] = useState(0);
  const [reflectionForPlan, setReflectionForPlan] = useState(false);
  const [impression, setImpression] = useState("");
  const [goals, setGoals] = useState<Record<string, { outcome: string; success: string }>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [showSample, setShowSample] = useState(false);
  const [completed, setCompleted] = useState({ "went-well": false, improve: false });
  const { data: projects, isLoading } = useProjects();
  const [search, setSearch] = useState("");
  const [draftFocusIds, setDraftFocusIds] = useState<string[]>([]);
  const [focusIds, setFocusIds] = useState<string[] | null>(null);
  const [savedPlan, setSavedPlan] = useState<QuarterPlanInput | null>(null);
  const [priorPlan, setPriorPlan] = useState<QuarterPlanInput | null>(null);
  const [currentReview, setCurrentReview] = useState<QuarterReviewInput | null>(null);
  const [priorReview, setPriorReview] = useState<QuarterReviewInput | null>(null);
  const [expandedReview, setExpandedReview] = useState<"current" | "previous" | null>(null);
  const [savingReview, setSavingReview] = useState(false);
  const [reviewError, setReviewError] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Retry reloads the same quarter.
  useEffect(() => {
    let active = true;
    const planning = window.todu.planning;
    Promise.all([
      planning.getQuarter(quarterKey),
      planning.getQuarter(previousQuarterKey),
      planning.getQuarterReview(quarterKey),
      planning.getQuarterReview(previousQuarterKey),
    ])
      .then(([result, prior, currentNotes, priorNotes]) => {
        if (!active) return;
        if (!result.ok || !prior.ok || !currentNotes.ok || !priorNotes.ok) {
          setLoadError(true);
          return;
        }
        setPriorPlan(prior.value);
        setCurrentReview(currentNotes.value);
        setPriorReview(priorNotes.value);
        const plan = result.value;
        if (plan) {
          const ids = plan.focusProjects.map((project) => project.id);
          setSavedPlan(plan);
          setFocusIds(ids);
          setDraftFocusIds(ids);
          setGoals(
            Object.fromEntries(
              plan.goals.map(({ id, outcome, success }) => [id, { outcome, success }]),
            ),
          );
          setScreen("plan");
        }
        setLoaded(true);
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, [quarterKey, previousQuarterKey, loadAttempt]);

  const allProjects = (projects ?? [])
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  const projectForId = (id: string) =>
    allProjects.find((project) => project.id === id) ??
    savedPlan?.focusProjects.find((project) => project.id === id);
  const focusProjects = (focusIds ?? []).flatMap((id) => projectForId(id) ?? []);
  const selectedProjects = draftFocusIds.flatMap((id) => projectForId(id) ?? []);
  const query = search.trim().toLowerCase();
  const candidates = allProjects
    .filter(
      (project) =>
        !draftFocusIds.includes(project.id) &&
        (query
          ? project.name.toLowerCase().includes(query)
          : project.status === "active" && project.priority === "high"),
    )
    .slice(0, query ? 8 : 5);
  const topics = quarterTopics.map((topic) => ({
    id: topic.toLowerCase(),
    name: topic,
    isProject: false,
  }));
  const areas = [
    ...focusProjects.map((project) => ({ id: project.id, name: project.name, isProject: true })),
    ...topics,
  ];
  const walkthrough = screen === "went-well" || screen === "improve" ? screen : null;
  const reviewProjects = (reflectionForPlan ? priorPlan : savedPlan)?.focusProjects ?? [];
  const reviewAreas = [
    ...reviewProjects.map((project) => ({ ...project, isProject: true })),
    ...topics,
  ];
  const stepAreas = walkthrough ? reviewAreas : areas;
  const displayedReview = reflectionForPlan ? priorReview : currentReview;
  const displayedReviewPeriod = reflectionForPlan ? previousQuarterKey : quarterKey;
  const area = stepAreas[Math.min(step, stepAreas.length - 1)];
  const pass = screen === "improve" ? 1 : 0;
  const prompt = walkthrough ? quarterPrompts[pass] : null;
  const sectionCopy = (quarterSectionCopy[area.isProject ? "project" : area.id] ??
    quarterSectionCopy.project)[pass];
  const reviewedProjectIndex = reviewProjects.findIndex(({ id }) => id === area.id);
  const reviewTakeaway = area.isProject
    ? sampleQuarterProjectTakeaways[reviewedProjectIndex % sampleQuarterProjectTakeaways.length]
    : sampleQuarterTopicTakeaways[area.id];
  const reflectionPrompt = area.isProject
    ? pass === 0
      ? `What went well with ${area.name}?`
      : `What could improve for ${area.name}?`
    : (prompt ?? "");
  const impressionPrompt = reflectionForPlan
    ? `How did ${previousQuarter} feel overall?`
    : "How did the quarter feel overall?";
  const noteKey = `${reflectionForPlan ? "previous" : "current"}:${area.id}:${pass}`;
  const heading =
    screen === "unplanned"
      ? "No quarter plan yet"
      : screen === "review-notes"
        ? `${displayedReviewPeriod} review notes`
        : screen === "intro"
          ? "Overall impression"
          : screen === "menu"
            ? "Quarterly review"
            : screen === "goals"
              ? "Focus Projects"
              : screen === "planning"
                ? "Set quarter goals"
                : screen === "plan"
                  ? "Quarter plan"
                  : screen === "ai"
                    ? "AI review"
                    : area.isProject
                      ? "Focus Projects"
                      : area.name;

  function startReview(forPlan: boolean) {
    setReflectionForPlan(forPlan);
    setCompleted({ "went-well": false, improve: false });
    const review = forPlan ? priorReview : currentReview;
    const scope = forPlan ? "previous" : "current";
    setImpression(review?.impression ?? "");
    setNotes(
      Object.fromEntries(
        (review?.sections ?? []).flatMap((section) => [
          [`${scope}:${section.id}:0`, section.wentWell],
          [`${scope}:${section.id}:1`, section.couldImprove],
        ]),
      ),
    );
    setShowSample(false);
    setReviewError(false);
    setStep(0);
    setScreen("intro");
  }

  async function finishReview(next: "goals" | "ai" | "review-notes") {
    if (savingReview) return;
    setSavingReview(true);
    setReviewError(false);
    const scope = reflectionForPlan ? "previous" : "current";
    const period = reflectionForPlan ? previousQuarterKey : quarterKey;
    const input: QuarterReviewInput = {
      impression,
      sections: [
        ...reviewAreas.map(({ id, name }) => ({
          id,
          name,
          wentWell: notes[`${scope}:${id}:0`] ?? "",
          couldImprove: notes[`${scope}:${id}:1`] ?? "",
        })),
        // Keep historical notes even if a project no longer appears in the plan.
        ...(displayedReview?.sections.filter(
          ({ id }) => !reviewAreas.some((area) => area.id === id),
        ) ?? []),
      ],
    };
    try {
      const result = await window.todu.planning.saveQuarterReview(period, input);
      if (!result.ok) {
        setReviewError(true);
        return;
      }
      if (reflectionForPlan) setPriorReview(input);
      else setCurrentReview(input);
      setStep(0);
      setShowSample(next === "ai");
      setExpandedReview(null);
      setScreen(next === "review-notes" && savedPlan ? "plan" : next);
    } catch {
      setReviewError(true);
    } finally {
      setSavingReview(false);
    }
  }

  async function finishPlan() {
    if (saving) return;
    setSaving(true);
    setSaveError(false);
    const input: QuarterPlanInput = {
      focusProjects: focusProjects.map(({ id, name }) => ({ id, name })),
      goals: areas.flatMap(({ id, name }) => {
        const goal = goals[id];
        return goal?.outcome.trim() ? [{ id, name, ...goal }] : [];
      }),
    };
    try {
      const result = await window.todu.planning.saveQuarter(quarterKey, input);
      if (!result.ok) {
        setSaveError(true);
        return;
      }
      setSavedPlan(input);
      setScreen("plan");
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  }

  if (loadError)
    return (
      <section className="review-preflight">
        <p role="alert">Could not load this quarter’s plan.</p>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            setLoadError(false);
            setLoadAttempt((attempt) => attempt + 1);
          }}
        >
          Retry
        </button>
      </section>
    );
  if (!loaded) return <p role="status">Loading quarter plan…</p>;

  function start(which: "went-well" | "improve") {
    setStep(0);
    setScreen(which);
  }

  return (
    <div className="quarter-preview">
      <section className="review-preflight" aria-labelledby="quarter-step">
        <p className="review-preflight-kicker">
          {screen === "plan" ? "Saved quarter plan" : "Quarterly walkthrough"}
        </p>
        <div className="quarter-walkthrough-header">
          <h3 id="quarter-step" aria-live="polite">
            {heading}
          </h3>
          {prompt && (
            <span className="quarter-step-label">
              {prompt} · {step + 1} of {stepAreas.length}
            </span>
          )}
          {screen === "planning" && (
            <span className="quarter-step-label">
              {step + 1} of {areas.length}
            </span>
          )}
        </div>
        {prompt && (
          <div className="quarter-note" role="group" aria-label={reflectionPrompt}>
            <strong>{reflectionPrompt}</strong>
            <span>
              {sectionCopy.guidance} A few lines are enough; skip it if nothing comes to mind.
            </span>
            <MarkdownEditor
              key={noteKey}
              placeholder={sectionCopy.placeholder}
              value={notes[noteKey] ?? ""}
              onChange={(value) => setNotes((previous) => ({ ...previous, [noteKey]: value }))}
            />
          </div>
        )}
        {screen === "menu" && (
          <>
            {reflectionForPlan && (
              <p>
                Looking back at {previousQuarterKey} before setting goals for the selected quarter.
                {!priorPlan &&
                  " No plan is saved for that quarter, so there are no Focus Projects to review."}
              </p>
            )}
            <div className="quarter-walkthrough-options">
              <section aria-label="What went well">
                <h4>What went well</h4>
                <p>
                  Keep this pass positive. Name what worked, what you’re proud of, and what you’d
                  like to keep doing. Save setbacks and changes for the other walkthrough.
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={isLoading}
                  onClick={() => start("went-well")}
                >
                  {completed["went-well"] ? "Revisit what went well" : "Start What went well"}
                </button>
              </section>
              <section aria-label="What could improve">
                <h4>What could improve</h4>
                <p>
                  Keep this pass constructive. Name what got in the way and what you’d try
                  differently next quarter. Leave the wins in What went well.
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={isLoading}
                  onClick={() => start("improve")}
                >
                  {completed.improve ? "Revisit what could improve" : "Start What could improve"}
                </button>
              </section>
            </div>
            <p>
              Both walkthroughs cover the same sections. The optional AI review comes after both.
            </p>
            <div className="quarter-suggestion-actions">
              {!reflectionForPlan && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setScreen(savedPlan ? "plan" : "unplanned")}
                >
                  Back to quarter
                </button>
              )}
              {completed["went-well"] && completed.improve && (
                <>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={savingReview}
                    onClick={() => finishReview(reflectionForPlan ? "goals" : "review-notes")}
                  >
                    {savingReview
                      ? "Saving…"
                      : reflectionForPlan
                        ? "Save review and continue"
                        : "Save review"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={savingReview}
                    onClick={() => finishReview("ai")}
                  >
                    Save and preview AI review
                  </button>
                </>
              )}
            </div>
          </>
        )}
        {screen === "intro" && (
          <div className="quarter-note" role="group" aria-label={impressionPrompt}>
            <strong>{impressionPrompt}</strong>
            <span>
              Write a few sentences from memory before looking at your notes or tasks. The point is
              to capture what stands out to you first. You’ll go into the details in the two
              walkthroughs that follow.
            </span>
            <MarkdownEditor
              placeholder="What felt good, hard, or surprising? It’s okay to skip this."
              value={impression}
              onChange={setImpression}
            />
          </div>
        )}
        {screen === "unplanned" && (
          <>
            <p>
              Look back at {previousQuarterKey} before choosing what to focus on in {quarterKey}.
            </p>
            <div className="quarter-suggestion-actions">
              <button type="button" className="btn btn-primary" onClick={() => startReview(true)}>
                Start planning
              </button>
              {currentReview ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setReflectionForPlan(false);
                    setScreen("review-notes");
                  }}
                >
                  View this quarter’s review
                </button>
              ) : (
                canReview && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => startReview(false)}
                  >
                    Start quarterly review
                  </button>
                )
              )}
            </div>
          </>
        )}
        {screen === "goals" && (
          <>
            <p>
              Choose the projects you want to focus on this quarter. This list is for this quarter
              only and doesn’t change any project’s priority.
            </p>
            <div className="quarter-walkthrough-options">
              <section aria-label="Selected projects">
                <h4>
                  Selected{selectedProjects.length > 0 ? ` (${selectedProjects.length})` : ""}
                </h4>
                {selectedProjects.length === 0 ? (
                  <p>No projects selected yet.</p>
                ) : (
                  <ul className="quarter-picker-list">
                    {selectedProjects.map((project) => (
                      <li key={project.id}>
                        <span>{project.name}</span>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          aria-label={`Remove ${project.name}`}
                          onClick={() =>
                            setDraftFocusIds((ids) => ids.filter((id) => id !== project.id))
                          }
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section aria-label="Find projects">
                <label className="quarter-note">
                  <strong>Search all projects</strong>
                  <input
                    className="quarter-project-search"
                    type="search"
                    value={search}
                    placeholder="Search by project name"
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </label>
                <h4>{query ? "Search results" : "Suggestions"}</h4>
                {!query && <p>Currently high-priority projects. Nothing is added automatically.</p>}
                {isLoading ? (
                  <p>Loading projects…</p>
                ) : candidates.length === 0 ? (
                  <p>
                    {query
                      ? "No unselected projects match."
                      : "No more suggestions. Search to add another project."}
                  </p>
                ) : (
                  <ul className="quarter-picker-list">
                    {candidates.map((project) => (
                      <li key={project.id}>
                        <span>{project.name}</span>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          aria-label={`Add ${project.name}`}
                          onClick={() => setDraftFocusIds((ids) => [...ids, project.id])}
                        >
                          Add
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
            <div className="quarter-suggestion-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={isLoading}
                onClick={() => {
                  setFocusIds([...draftFocusIds]);
                  setStep(0);
                  setScreen("planning");
                }}
              >
                Continue planning
              </button>
            </div>
          </>
        )}
        {screen === "planning" && (
          <>
            <h4>{area.isProject ? `Focus Projects · ${area.name}` : area.name}</h4>
            {showSample && reviewTakeaway && (
              <aside className="quarter-suggestion" aria-label="Sample review takeaway">
                <strong>From the review · {previousQuarter}</strong>
                <p>{reviewTakeaway}</p>
                <small>Sample takeaway, not a suggested goal.</small>
              </aside>
            )}
            <p>Leave this blank if you don’t want to set a goal here.</p>
            <div
              className="quarter-note"
              role="group"
              aria-label="What do you want to be true by the end of the quarter?"
            >
              <strong>What do you want to be true by the end of the quarter?</strong>
              <MarkdownEditor
                key={`outcome:${area.id}`}
                value={goals[area.id]?.outcome ?? ""}
                placeholder="Describe the outcome you want."
                onChange={(value) =>
                  setGoals((previous) => ({
                    ...previous,
                    [area.id]: { outcome: value, success: previous[area.id]?.success ?? "" },
                  }))
                }
              />
            </div>
            <div
              className="quarter-note"
              role="group"
              aria-label="How will you know you got there?"
            >
              <strong>How will you know you got there?</strong>
              <MarkdownEditor
                key={`success:${area.id}`}
                value={goals[area.id]?.success ?? ""}
                placeholder="Name a milestone or a clear sign of progress."
                onChange={(value) =>
                  setGoals((previous) => ({
                    ...previous,
                    [area.id]: { outcome: previous[area.id]?.outcome ?? "", success: value },
                  }))
                }
              />
            </div>
          </>
        )}
        {screen === "plan" && (
          <>
            <h4>Focus Projects</h4>
            {focusProjects.length > 0 ? (
              <ul>
                {focusProjects.map((project) => (
                  <li key={project.id}>{project.name}</li>
                ))}
              </ul>
            ) : (
              <p>No focus projects selected.</p>
            )}
            <h4>Goals</h4>
            {areas.some((item) => goals[item.id]?.outcome.trim()) ? (
              areas.map((item) => {
                const goal = goals[item.id];
                return goal?.outcome.trim() ? (
                  <div key={item.id} className="quarter-goal">
                    <div>
                      <strong>{item.name}</strong>
                      <MarkdownEditor value={goal.outcome} editable={false} />
                    </div>
                    {goal.success.trim() && (
                      <div>
                        <strong>Sign of progress</strong>
                        <MarkdownEditor value={goal.success} editable={false} />
                      </div>
                    )}
                  </div>
                ) : null;
              })
            ) : (
              <p>No goals entered.</p>
            )}
            <div className="quarter-suggestion-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setScreen("goals")}
              >
                Edit Focus Projects
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setStep(0);
                  setScreen("planning");
                }}
              >
                Edit goals
              </button>
              {priorReview && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  aria-expanded={expandedReview === "previous"}
                  onClick={() =>
                    setExpandedReview(expandedReview === "previous" ? null : "previous")
                  }
                >
                  {expandedReview === "previous" ? "Hide" : "View"} {previousQuarterKey} review
                </button>
              )}
              {currentReview ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  aria-expanded={expandedReview === "current"}
                  onClick={() => setExpandedReview(expandedReview === "current" ? null : "current")}
                >
                  {expandedReview === "current" ? "Hide" : "View"} this quarter’s review
                </button>
              ) : (
                canReview && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => startReview(false)}
                  >
                    Start quarterly review
                  </button>
                )
              )}
            </div>
            {expandedReview === "previous" && priorReview && (
              <section
                className="quarter-ai-overview"
                aria-label={`${previousQuarterKey} review notes`}
              >
                <h4>{previousQuarterKey} review notes</h4>
                <SavedReviewNotes review={priorReview} />
              </section>
            )}
            {expandedReview === "current" && currentReview && (
              <section className="quarter-ai-overview" aria-label={`${quarterKey} review notes`}>
                <h4>{quarterKey} review notes</h4>
                <SavedReviewNotes review={currentReview} />
              </section>
            )}
            {!canReview && <p>Quarterly review opens after this quarter ends.</p>}
          </>
        )}
        {screen === "review-notes" && displayedReview && (
          <div className="quarter-ai-overview">
            <SavedReviewNotes review={displayedReview} />
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setScreen("unplanned")}
            >
              Back to quarter
            </button>
          </div>
        )}
        {screen === "ai" && (
          <>
            <p>
              {reflectionForPlan
                ? `Looking back at ${previousQuarter}.`
                : "Looking back at this quarter."}
            </p>
            {showSample && (
              <div
                className="quarter-ai-overview"
                role="group"
                aria-label="AI perspectives by section"
              >
                <p>
                  <small>
                    Sample AI perspectives. This preview doesn’t analyze your notes or records.
                  </small>
                </p>
                <section aria-label="Focus Projects">
                  <h4>Focus Projects</h4>
                  {reviewProjects.length === 0 && <p>No focus projects saved for this quarter.</p>}
                  {reviewProjects.map((project, index) => (
                    <section key={project.id}>
                      <h5>{project.name}</h5>
                      <p>
                        {
                          sampleQuarterProjectPerspectives[
                            index % sampleQuarterProjectPerspectives.length
                          ]
                        }
                      </p>
                    </section>
                  ))}
                </section>
                <section>
                  <h4>Music</h4>
                  <p>
                    The practice notes show more progress in short sessions than in the occasional
                    long one. That suggests making it easier to pick up the instrument matters more
                    than carving out a whole evening.
                  </p>
                </section>
                <section>
                  <h4>Family</h4>
                  <p>
                    The calendar makes a couple of weeks look quiet, but the journal records time
                    together that wasn’t planned. Count the connection, not just whether the
                    original outing happened.
                  </p>
                </section>
                <section>
                  <h4>Work</h4>
                  <p>
                    Weekly reviews show that decisions moved faster after someone wrote down the
                    options. Making that a habit would build on your strongest contributions without
                    putting more meetings on the calendar.
                  </p>
                </section>
                <section>
                  <h4>Education</h4>
                  <p>
                    The task where you used the new skill shows more progress than the unfinished
                    course suggests. Next time, let a real problem guide what you study rather than
                    treating course completion as the goal.
                  </p>
                </section>
                <section>
                  <h4>Health</h4>
                  <p>
                    The habit record suggests the simpler routine held up during busy weeks. That’s
                    a better baseline for next quarter than trying to recreate your strongest week.
                  </p>
                </section>
                <section>
                  <h4>Finance</h4>
                  <p>
                    The sample reviews show fewer surprises once spending was checked weekly, even
                    though the total didn’t drop much. The useful change was noticing sooner, so you
                    could make a choice before month-end.
                  </p>
                </section>
              </div>
            )}
            {reflectionForPlan && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setStep(0);
                  setScreen("goals");
                }}
              >
                Choose Focus Projects
              </button>
            )}
          </>
        )}
        {reviewError && (
          <p role="alert">Could not save the review. Your notes are still here. Try again.</p>
        )}
        {saveError && (
          <p role="alert">
            Could not save this quarter’s plan. Your entries are still here. Try again.
          </p>
        )}
        <nav className="quarter-walkthrough-nav" aria-label="Quarterly walkthrough navigation">
          {screen === "intro" && (
            <button type="button" className="btn btn-primary" onClick={() => setScreen("menu")}>
              Next
            </button>
          )}
          {screen === "menu" && (
            <button type="button" className="btn btn-secondary" onClick={() => setScreen("intro")}>
              Back
            </button>
          )}
          {screen === "ai" && (
            <button type="button" className="btn btn-secondary" onClick={() => setScreen("menu")}>
              Back to review
            </button>
          )}
          {screen === "planning" && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => (step > 0 ? setStep(step - 1) : setScreen("goals"))}
              >
                Back
              </button>
              {step < areas.length - 1 ? (
                <button type="button" className="btn btn-primary" onClick={() => setStep(step + 1)}>
                  Next
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={saving}
                  onClick={finishPlan}
                >
                  {saving ? "Saving…" : "Finish plan"}
                </button>
              )}
            </>
          )}
          {walkthrough && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => (step > 0 ? setStep(step - 1) : setScreen("menu"))}
              >
                Back
              </button>
              {step < stepAreas.length - 1 ? (
                <button type="button" className="btn btn-primary" onClick={() => setStep(step + 1)}>
                  Next
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setCompleted((previous) => ({ ...previous, [walkthrough]: true }));
                    setScreen("menu");
                  }}
                >
                  Finish walkthrough
                </button>
              )}
            </>
          )}
        </nav>
      </section>
    </div>
  );
}

export function ReviewView({
  mode = "Review",
  onOpenProject,
  onViewTasks,
}: {
  mode?: "Review" | "Plan";
  onOpenProject?: (projectId: string) => void;
  onViewTasks?: (scope: ReviewTaskScope) => void;
}) {
  const isReview = mode === "Review";
  const [period, setPeriod] = useState<Period>("Week");
  const [date, setDate] = useState(() => move("Week", new Date(), -1));
  const [previewFor, setPreviewFor] = useState<string | null>(null);
  const label = describePeriod(period, date);
  const [previewPlan, setPreviewPlan] = useState<WeeklyPlanPreview | null>(null);
  const weekStart = new Date(date.getFullYear(), date.getMonth(), date.getDate() - date.getDay());
  const key = dateKey(weekStart);
  const weekEndKey = dateKey(
    new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6),
  );
  const plan = previewPlan?.weekStart === key ? previewPlan : null;
  const journalSection = /^## Journal Highlights[ \t]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m;
  const journalHighlights = plan?.reviewMarkdown?.match(journalSection)?.[1].trim();

  useEffect(() => {
    void window.todu.planning
      .previewPlan?.()
      .then(setPreviewPlan)
      .catch(() => {});
  }, []);

  return (
    <section className={isReview ? "review-view" : "review-view plan-view"}>
      <h2>{mode}</h2>
      <div className="tab-bar" role="group" aria-label={`${mode} cadence`}>
        {periods.map((item) => (
          <button
            key={item}
            type="button"
            className={`tab-bar-item${item === period ? " tab-bar-item-active" : ""}`}
            aria-pressed={item === period}
            onClick={() => setPeriod(item)}
          >
            {item}
          </button>
        ))}
      </div>
      <div className="review-period-bar">
        <h3 aria-live="polite">{label}</h3>
        <div className="review-period-controls" role="group" aria-label={`${mode} period`}>
          <button
            type="button"
            aria-label={`Previous ${period.toLowerCase()}`}
            onClick={() => setDate((value) => move(period, value, -1))}
          >
            ‹
          </button>
          <button type="button" onClick={() => setDate(new Date())}>
            Today
          </button>
          <button
            type="button"
            aria-label={`Next ${period.toLowerCase()}`}
            onClick={() => setDate((value) => move(period, value, 1))}
          >
            ›
          </button>
        </div>
      </div>
      {period === "Quarter" && !isReview && (
        <QuarterPreview
          key={quarterPeriodKey(date)}
          quarterKey={quarterPeriodKey(date)}
          canReview={new Date() >= move("Quarter", date, 1)}
          previousQuarter={describePeriod("Quarter", move("Quarter", date, -1)).split(" · ")[0]}
          previousQuarterKey={quarterPeriodKey(move("Quarter", date, -1))}
        />
      )}
      {period === "Week" &&
        !isReview &&
        (plan ? (
          <WeeklyPlanSummary
            markdown={plan.markdown}
            reviewed={Boolean(plan.reviewMarkdown)}
            projectProgress={plan.projectProgress}
            minimumOutcomes={plan.minimumOutcomes}
            journalHighlights={journalHighlights}
            focusProjectReviews={plan.focusProjectReviews}
            otherProjectProgress={plan.otherProjectProgress}
            periodLabel={label}
            weekStart={key}
            weekEnd={weekEndKey}
            onOpenProject={onOpenProject}
            onViewTasks={onViewTasks}
          />
        ) : (
          <p>No plan loaded for this week.</p>
        ))}
      {period === "Week" && isReview && (
        <section className="review-preflight" aria-labelledby="review-preflight-heading">
          <p className="review-preflight-kicker">Prototype preview</p>
          <h3 id="review-preflight-heading">What this review will use</h3>
          {plan ? (
            <>
              <h4>Saved weekly plan</h4>
              <SavedPlan markdown={plan.markdown} />
              <p>
                Todu will compare this plan with the week's journal entries, completed tasks, and
                task comments.
              </p>
            </>
          ) : (
            <>
              <h4>No plan loaded for this week</h4>
              <p>
                Todu will summarize the week's journal entries, completed tasks, and task comments
                without a plan comparison.
              </p>
            </>
          )}
          <button type="button" className="btn btn-primary" onClick={() => setPreviewFor(label)}>
            Generate review
          </button>
          {previewFor === label && (
            <p role="status">This is a preview. Review generation isn't connected yet.</p>
          )}
        </section>
      )}
    </section>
  );
}
