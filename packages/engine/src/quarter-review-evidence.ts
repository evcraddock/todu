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

export async function getQuarterEvidence(
  catalog: DocHandle<CatalogDocument>,
  repo: Repo,
  todu: Pick<Todu, "habit" | "note" | "task">,
  period: string,
  timezone: string,
) {
  const bounds = quarterBounds(period, timezone);
  const inRange = (date: string) => date >= bounds.start && date < bounds.end;
  const catalogData = catalog.doc();
  const projects = new Map(catalogData.projects.map((p) => [p.id, p.name]));
  // The most recent edit is not the completion date. Inspect the status transitions instead.
  const historyByTask = new Map<string, Array<{ task: Task; inserted: boolean }>>();
  for (const id of Object.values(catalogData.taskListDocIds)) {
    const handle = await repo.find<TaskListDocument>(id as DocumentId);
    const doc = handle.doc();
    for (const entry of getHistory(doc)) {
      const change = entry.change;
      if (!change.ops.some((operation) => operation.key === "status")) continue;
      const before = new Map(
        (view(doc, change.deps).tasks ?? []).map((task) => [task.id, task.status]),
      );
      const after = view(doc, [change.hash]).tasks ?? [];
      for (const task of after) {
        if (task.status !== "done" || before.get(task.id) === "done") continue;
        const list = historyByTask.get(task.id) ?? [];
        list.push({ task, inserted: !before.has(task.id) });
        historyByTask.set(task.id, list);
      }
    }
  }
  const completed = Array.from(historyByTask.values()).flatMap((events) => {
    events.sort((a, b) => a.task.updatedAt.localeCompare(b.task.updatedAt));
    // Moving a completed task copies it into a new project without completing it again.
    const first = events[0];
    const matching = events
      .filter((event) => (!event.inserted || event === first) && inRange(event.task.updatedAt))
      .at(-1);
    return matching ? [matching.task] : [];
  });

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
      source: task.id,
      title: task.title,
      description,
      project: projects.get(task.projectId) ?? null,
      completedAt: task.updatedAt,
      recurringTemplateId: task.templateId ?? null,
    });
  }
  const range = { createdFrom: bounds.first, createdTo: bounds.last, timezone };
  const titles = new Map<string, string>();
  for (const id of Object.values(catalogData.taskListDocIds)) {
    const handle = await repo.find<TaskListDocument>(id as DocumentId);
    for (const task of handle.doc().tasks) titles.set(task.id, task.title);
  }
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
