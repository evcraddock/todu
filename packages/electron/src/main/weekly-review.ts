import {
  type LifeCategory,
  type QuarterPlanInput,
  type Result,
  type Task,
  WEEKLY_RATINGS,
  type WeekPlanInput,
  type WeekReviewReport,
} from "@todu/core";
import type { Todu } from "@todu/engine";

type WeekEvidence = Extract<
  Awaited<ReturnType<Todu["planning"]["getWeekEvidence"]>>,
  { ok: true }
>["value"];
type ProjectActivity = Omit<WeekReviewReport["projects"][number], "summary">;

function read<T>(result: Result<T>): T {
  if (!result.ok) throw new Error("Could not load the weekly review context.");
  return result.value;
}

function healthReview(task: Task) {
  return task.title.trim().toLowerCase() === "weekly health review";
}

/** The recurring health assessment normally arrives the Sunday after the week it covers. */
async function loadHealthReview(todu: Todu, tasks: Task[], last: string) {
  const sunday = new Date(Date.parse(`${last}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  for (const date of [sunday, last]) {
    for (const task of tasks) {
      if (task.status !== "done" || task.scheduledDate !== date || !healthReview(task)) continue;
      const notes = read(await todu.note.list({ entityType: "task", entityId: task.id }));
      const comments = notes
        .filter((note) => note.contentApproval?.state !== "pendingApproval" && note.content.trim())
        .map(({ id, createdAt, content }) => ({ source: id, date: createdAt, content }));
      if (comments.length) return { taskId: task.id, scheduledDate: date, comments };
    }
  }
  return null;
}

/** Enrich the daemon's period evidence without sending the rest of the catalog to the model. */
export async function weeklyReviewInput(
  todu: Todu,
  facts: WeekEvidence,
  originalPlan: WeekPlanInput | string | null,
  quarterlyPlan: QuarterPlanInput | null,
  categories: LifeCategory[],
) {
  const tasks = read(await todu.task.list());
  const names = new Map(read(await todu.project.list()).map(({ id, name }) => [id, name]));
  const { bounds, completedTasks, canceledTasks, scheduledTasks, taskComments, habits, ...other } =
    facts;
  const health = await loadHealthReview(todu, tasks, bounds.last);
  const healthNotes = new Set(health?.comments.map((note) => note.source));
  const comments = new Map<string, typeof taskComments>();
  const unmatched = [];
  for (const note of taskComments) {
    if (!note.taskId) {
      unmatched.push(note);
      continue;
    }
    const group = comments.get(note.taskId) ?? [];
    group.push(note);
    comments.set(note.taskId, group);
  }
  const completed = new Map(completedTasks.map((task) => [task.source, task]));
  const canceled = new Map(canceledTasks.map((task) => [task.source, task.canceledAt]));
  const scheduled = new Set(scheduledTasks.map((task) => task.source));
  const planned = new Set(typeof originalPlan === "object" ? originalPlan?.taskIds : []);
  const projects = new Map<string, ProjectActivity>();
  for (const project of other.newProjects) {
    projects.set(project.source, {
      id: project.source,
      name: project.name,
      taskIds: [],
      taskCount: 0,
    });
  }
  const records = [];
  for (const task of tasks) {
    const { id, title, projectId, status } = task;
    const notes = comments.get(id) ?? [];
    comments.delete(id);
    const done = completed.get(id);
    const canceledAt = canceled.get(id);
    const reading =
      status === "inprogress" && task.labels.some((label) => /^(book|reading)$/i.test(label));
    const activity = done || canceledAt || notes.length;
    if (!activity && !scheduled.has(id) && !planned.has(id) && !reading) continue;
    const name = names.get(projectId) ?? projectId;
    if (activity) {
      const project: ProjectActivity = projects.get(projectId) ?? {
        id: projectId,
        name,
        taskIds: [],
        taskCount: 0,
      };
      project.taskIds.push(id);
      project.taskCount = project.taskIds.length;
      projects.set(projectId, project);
    }
    let description = done?.description;
    if (!done && (notes.length || reading)) {
      const detail = await todu.task.get(id);
      if (detail.ok) {
        if (detail.value.descriptionApproval?.state !== "pendingApproval")
          description = detail.value.description;
      } else if (detail.error.type !== "not-found")
        throw new Error("Could not load weekly task details.");
    }
    records.push({
      id,
      title,
      projectId,
      project: name,
      currentStatus: status,
      description,
      scheduledDate: task.scheduledDate,
      recurringTemplateId: task.templateId,
      estimatedCompletedAt: done?.completedAt,
      estimatedCanceledAt: canceledAt,
      inProgressReading: reading || undefined,
      // Keep in-week attribution even when the assessment supplies the same text.
      comments: notes
        .filter((note) => !healthNotes.has(note.source))
        .map(({ source, date, content }) => ({ source, date, content })),
    });
  }
  const currentHabits = new Map(read(await todu.habit.list()).map((habit) => [habit.id, habit]));
  const habitActivity = [];
  const asOf = new Date().toISOString();
  for (const { longestStreak, ...week } of habits) {
    const habit = currentHabits.get(week.source);
    // A later pause must not erase the week's recorded check-ins.
    let streak = null;
    if (habit && !habit.paused) {
      const today = new Intl.DateTimeFormat("sv-SE", { timeZone: habit.timezone }).format(
        new Date(asOf),
      );
      if (habit.startDate <= today && (!habit.endDate || habit.endDate >= today)) {
        streak = read(await todu.habit.streak(habit.id));
      }
    }
    habitActivity.push({
      ...week,
      project: habit && names.get(habit.projectId),
      pausedAtReview: habit?.paused,
      longestStreakInWeek: longestStreak,
      streakAtReview: streak && { asOf, current: streak.current, longest: streak.longest },
    });
  }
  return {
    originalPlan,
    quarterlyPlan,
    categories,
    projects: [...projects.values()],
    evidence: {
      ...other,
      bounds,
      tasks: records,
      unmatchedComments: [...unmatched, ...Array.from(comments.values()).flat()],
      habits: habitActivity,
      weeklyHealthReview: health,
    },
  };
}

function requiredText(value: unknown): string {
  if (typeof value !== "string" || !value.trim())
    throw new Error("The model returned an incomplete weekly review.");
  return value.trim();
}

function sections(value: unknown, expected: { id: string }[]) {
  if (!Array.isArray(value) || value.length !== expected.length)
    throw new Error("The model omitted or added weekly review sections.");
  return expected.map(({ id }) => {
    const row = value.find((item) => item?.id === id);
    return { summary: requiredText(row?.summary), rating: row?.rating };
  });
}

/** Validate the entire replacement before saving. IDs, names and navigation come from Todu. */
export function parseWeeklyReview(
  markdown: string,
  {
    categories,
    projects,
    originalPlan,
    quarterlyPlan,
  }: Pick<
    Awaited<ReturnType<typeof weeklyReviewInput>>,
    "categories" | "projects" | "originalPlan" | "quarterlyPlan"
  >,
  modelId: string,
): WeekReviewReport {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(markdown.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ""));
  } catch {
    throw new Error("The model did not return a usable weekly review.");
  }
  const reflections = sections(raw?.categories, categories);
  const activity = sections(raw?.projects, projects);
  return {
    overview: requiredText(raw.overview),
    journal: requiredText(raw.journal),
    projects: projects.map((project, index) => ({ ...project, summary: activity[index].summary })),
    categories: categories.map(({ id, name }, index) => {
      const { summary, rating } = reflections[index];
      const goal = quarterlyPlan?.goals.some((item) => item.id === id);
      return {
        id,
        name,
        summary,
        rating: goal
          ? (WEEKLY_RATINGS.find(
              (choice) => choice === rating && choice !== "No quarterly goal set",
            ) ?? "Insufficient evidence")
          : "No quarterly goal set",
      };
    }),
    ...(originalPlan ? { focusAlignment: requiredText(raw.focusAlignment) } : {}),
    lookingAhead: requiredText(raw.lookingAhead),
    modelId,
    generatedAt: new Date().toISOString(),
  };
}
