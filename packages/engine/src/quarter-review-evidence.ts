import { getHistory, view } from "@automerge/automerge/slim";
import type { DocHandle, DocumentId, Repo } from "@automerge/automerge-repo/slim";
import {
  type CatalogDocument,
  dateToTimezoneISO,
  type HabitHistoryEntry,
  type Note,
  type Result,
  type Task,
  type TaskListDocument,
} from "@todu/core";
import type { Todu } from "./todu.js";

function read<T>(result: Result<T>): T {
  if (!result.ok) throw new Error("Could not load quarter evidence.");
  return result.value;
}

export function quarterBounds(period: string, timezone: string) {
  const match = /^(\d{4})-Q([1-4])$/.exec(period);
  if (!match) throw new Error("Expected a quarter in YYYY-Q1 through YYYY-Q4 format.");
  const year = Number(match[1]);
  const month = (Number(match[2]) - 1) * 3;
  const day = (offset: number, date: number) =>
    new Date(Date.UTC(year, month + offset, date)).toISOString().slice(0, 10);
  const first = day(0, 1);
  const last = day(3, 0);
  return {
    period,
    first,
    last,
    timezone,
    start: dateToTimezoneISO(first, "start", timezone),
    end: dateToTimezoneISO(day(3, 1), "start", timezone),
  };
}

export function weekBounds(period: string, timezone: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(period)) throw new Error("Expected a Sunday date.");
  const start = new Date(`${period}T00:00:00Z`);
  if (
    Number.isNaN(start.valueOf()) ||
    start.getUTCDay() !== 0 ||
    start.toISOString().slice(0, 10) !== period
  )
    throw new Error("Expected a Sunday date.");
  const day = (offset: number) =>
    new Date(start.valueOf() + offset * 86_400_000).toISOString().slice(0, 10);
  return {
    period,
    first: period,
    last: day(6),
    timezone,
    start: dateToTimezoneISO(period, "start", timezone),
    end: dateToTimezoneISO(day(7), "start", timezone),
  };
}

export function summarizeQuarterHabit(history: HabitHistoryEntry[], first: string, last: string) {
  const scheduled = history
    .filter((row) => row.scheduled && row.date >= first && row.date <= last)
    .sort((a, b) => a.date.localeCompare(b.date));
  let run = 0;
  let longestStreak = 0;
  let checkIns = 0;
  for (const row of scheduled) {
    if (row.completed) {
      checkIns++;
      run++;
      longestStreak = Math.max(longestStreak, run);
    } else {
      run = 0;
    }
  }
  return {
    scheduledOpportunities: scheduled.length,
    checkIns,
    completionRate: scheduled.length ? checkIns / scheduled.length : null,
    longestStreak,
  };
}

type EvidenceSources = Pick<Todu, "habit" | "note" | "task">;

export function getQuarterEvidence(
  catalog: DocHandle<CatalogDocument>,
  repo: Repo,
  todu: EvidenceSources,
  period: string,
  timezone: string,
) {
  return getPeriodEvidence(catalog, repo, todu, quarterBounds(period, timezone), false);
}

export function getWeekEvidence(
  catalog: DocHandle<CatalogDocument>,
  repo: Repo,
  todu: EvidenceSources,
  period: string,
  timezone: string,
) {
  return getPeriodEvidence(catalog, repo, todu, weekBounds(period, timezone), true);
}

async function getPeriodEvidence(
  catalog: DocHandle<CatalogDocument>,
  repo: Repo,
  todu: EvidenceSources,
  bounds: ReturnType<typeof quarterBounds>,
  weekly: boolean,
) {
  const timezone = bounds.timezone;
  const inRange = (date: string) => date >= bounds.start && date < bounds.end;
  const catalogData = catalog.doc();
  const projects = new Map(catalogData.projects.map((p) => [p.id, p.name]));
  // The most recent edit is not the completion date. Inspect the status transitions instead.
  const historyByTask = new Map<string, Array<{ task: Task; inserted: boolean }>>();
  const canceledByTask = new Map<string, Array<{ task: Task; inserted: boolean }>>();
  const tasksAtWeekEnd = new Map<string, Task>();
  const titles = new Map<string, string>();
  for (const id of Object.values(catalogData.taskListDocIds)) {
    const handle = await repo.find<TaskListDocument>(id as DocumentId);
    const doc = handle.doc();
    for (const task of doc.tasks) titles.set(task.id, task.title);
    for (const entry of getHistory(doc)) {
      const change = entry.change;
      const statusChanged = change.ops.some((op) => op.key === "status");
      if (!weekly && !statusChanged) continue;
      const before = statusChanged
        ? new Map((view(doc, change.deps).tasks ?? []).map((task) => [task.id, task.status]))
        : new Map();
      for (const task of view(doc, [change.hash]).tasks ?? []) {
        const prior = tasksAtWeekEnd.get(task.id);
        if (
          weekly &&
          task.updatedAt < bounds.end &&
          (!prior || prior.updatedAt <= task.updatedAt)
        ) {
          tasksAtWeekEnd.set(task.id, task);
        }
        if (!statusChanged || before.get(task.id) === task.status) continue;
        const map =
          task.status === "done"
            ? historyByTask
            : weekly && task.status === "canceled"
              ? canceledByTask
              : undefined;
        if (!map) continue;
        const list = map.get(task.id) ?? [];
        list.push({ task, inserted: !before.has(task.id) });
        map.set(task.id, list);
      }
    }
  }
  const transitionsInRange = (history: typeof historyByTask) =>
    Array.from(history.values()).flatMap((events) => {
      events.sort((a, b) => a.task.updatedAt.localeCompare(b.task.updatedAt));
      // A copied task does not enter its status again when it moves projects.
      const first = events[0];
      const matching = events
        .filter((event) => (!event.inserted || event === first) && inRange(event.task.updatedAt))
        .at(-1);
      return matching ? [matching.task] : [];
    });
  const completed = transitionsInRange(historyByTask);
  const summarizeTask = (task: Task) => ({
    source: task.id,
    title: task.title,
    projectId: task.projectId,
    project: projects.get(task.projectId) ?? null,
    scheduledDate: task.scheduledDate ?? null,
    recurringTemplateId: task.templateId ?? null,
  });
  const canceledTasks = transitionsInRange(canceledByTask).map((task) => ({
    ...summarizeTask(task),
    canceledAt: task.updatedAt,
  }));
  const scheduledTasks = [...tasksAtWeekEnd.values()]
    .filter(
      ({ scheduledDate }) =>
        scheduledDate && scheduledDate >= bounds.first && scheduledDate <= bounds.last,
    )
    .map((task) => ({ ...summarizeTask(task), statusAtWeekEnd: task.status }));

  let omittedUnapprovedNotes = 0;
  function evidenceNotes(notes: Note[]) {
    return notes.flatMap((note) => {
      if (note.contentApproval?.state === "pendingApproval") {
        omittedUnapprovedNotes++;
        return [];
      }
      return [
        {
          source: note.id,
          date: note.createdAt,
          content: note.content,
          taskId: note.entityId ?? null,
        },
      ];
    });
  }

  let omittedUnapprovedDescriptions = 0;
  const completedTasks = [];
  for (const task of completed) {
    const detail = await todu.task.get(task.id);
    // A removed task may still have a recorded completion in its project's history.
    let description: string | null = null;
    if (detail.ok) {
      if (detail.value.descriptionApproval?.state === "pendingApproval") {
        omittedUnapprovedDescriptions++;
      } else {
        description = detail.value.description ?? null;
      }
    } else if (detail.error.type !== "not-found") {
      throw new Error("Could not load completed task details.");
    }
    completedTasks.push({
      ...summarizeTask(task),
      description,
      completedAt: task.updatedAt,
    });
  }
  const range = { createdFrom: bounds.first, createdTo: bounds.last, timezone };
  const taskComments = evidenceNotes(
    read(await todu.note.list({ ...range, entityType: "task" })).filter((note) =>
      inRange(note.createdAt),
    ),
  ).map((note) => ({ ...note, taskTitle: titles.get(note.taskId ?? "") ?? null }));
  const journal = evidenceNotes(
    read(await todu.note.list({ ...range, journal: true })).filter((note) =>
      inRange(note.createdAt),
    ),
  );
  const habits = [];
  // Habit history returns scheduled dates relative to today, in the habit's timezone.
  const historyDays = Math.max(
    1,
    Math.ceil((Date.now() - Date.parse(bounds.start)) / 86_400_000) + 3,
  );
  for (const habit of catalogData.habits) {
    if (habit.startDate > bounds.last || (habit.endDate && habit.endDate < bounds.first)) continue;
    const history = read(await todu.habit.history(habit.id, historyDays));
    habits.push({
      source: habit.id,
      title: habit.title,
      ...summarizeQuarterHabit(history, bounds.first, bounds.last),
    });
  }

  return {
    bounds,
    counts: {
      completedTasks: completedTasks.length,
      completedRecurringOccurrences: completedTasks.filter((task) => task.recurringTemplateId)
        .length,
    },
    completedTasks,
    scheduledTasks,
    canceledTasks,
    taskComments,
    journal,
    habits,
    newProjects: catalogData.projects
      .filter((project) => inRange(project.createdAt))
      .map((project) => ({
        source: project.id,
        name: project.name,
        createdAt: project.createdAt,
        description: project.description ?? null,
      })),
    evidenceLimits: [
      "Habit opportunities use each habit’s recorded schedule, not a reconstruction of past schedule changes or pauses.",
      "Standalone journal entries are period context, not necessarily linked to a task.",
      "Deleted or unavailable project histories cannot be counted.",
      ...(omittedUnapprovedDescriptions
        ? [`${omittedUnapprovedDescriptions} unapproved task descriptions were omitted.`]
        : []),
      ...(omittedUnapprovedNotes
        ? [`${omittedUnapprovedNotes} unapproved notes were omitted.`]
        : []),
    ],
  };
}
