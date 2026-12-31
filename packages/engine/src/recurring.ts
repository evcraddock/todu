import crypto from "node:crypto";
import type { DocHandle, DocumentId, Repo } from "@automerge/automerge-repo";
import {
  type CatalogDocument,
  type CreateRecurringInput,
  type CreateTaskInput,
  createRecurringId,
  err,
  generateScheduledTaskId,
  notFound,
  ok,
  type ProjectId,
  type RecurringFilter,
  type RecurringId,
  type RecurringTemplate,
  type Result,
  type Task,
  type TaskId,
  type TaskListDocument,
  type UpdateRecurringInput,
  validateCreateRecurringInput,
  validateTimezone,
  validateUpdateRecurringInput,
  validationError,
} from "@todu/core";
import {
  describeSchedule,
  isScheduledDate,
  legacyOccurrenceDates,
  nextOccurrence,
  nextOccurrences,
  todayInTimezone,
} from "./schedule.js";
import { registerProcessor } from "./scheduling.js";
import { createTaskNamespace } from "./tasks.js";
import type { RecurringNamespace } from "./todu.js";

// ============================================================================
// Recurring template namespace — CRUD + task generation
// ============================================================================

type StoredTemplate = CatalogDocument["recurringTemplates"][number];

export function createRecurringNamespace(
  catalog: DocHandle<CatalogDocument>,
  repo: Repo,
): RecurringNamespace {
  const taskNs = createTaskNamespace(catalog, repo);

  return {
    async create(input: CreateRecurringInput): Promise<Result<RecurringTemplate>> {
      const validationErr = validateCreateRecurringInput(input);
      if (validationErr) return err(validationErr);

      // Verify project exists
      const doc = catalog.doc();
      if (doc) {
        const project = doc.projects.find((p) => p.id === input.projectId);
        if (!project) return err(notFound("project", input.projectId));
      }

      const now = new Date().toISOString();
      const id = createRecurringId(`rec-${crypto.randomUUID().slice(0, 8)}`);

      // The start date is a lower bound, not necessarily a matching weekday.
      const initialNextDue = dueOnOrAfter(input, todayInTimezone(input.timezone));
      if (!initialNextDue) return err(noRemainingOccurrence());

      const template: RecurringTemplate = {
        id,
        title: input.title.trim(),
        projectId: input.projectId,
        labels: input.labels || [],
        priority: input.priority || "medium",
        schedule: input.schedule,
        timezone: input.timezone,
        startDate: input.startDate,
        nextDue: initialNextDue,
        missPolicy: input.missPolicy ?? "accumulate",
        skippedDates: [],
        paused: false,
        createdAt: now,
        updatedAt: now,
      };

      if (input.description !== undefined) {
        template.description = input.description;
      }
      if (input.endDate !== undefined) {
        template.endDate = input.endDate;
      }

      catalog.change((doc) => {
        doc.recurringTemplates.push({ ...template, calendarNextDue: initialNextDue });
      });

      return ok(template);
    },

    async list(filter?: RecurringFilter): Promise<Result<RecurringTemplate[]>> {
      const doc = catalog.doc();
      if (!doc) return ok([]);

      let templates = doc.recurringTemplates.map(cloneTemplate);

      if (filter?.paused !== undefined) {
        templates = templates.filter((t) => t.paused === filter.paused);
      }
      if (filter?.projectId !== undefined) {
        templates = templates.filter((t) => t.projectId === filter.projectId);
      }
      if (filter?.search) {
        const lowerQuery = filter.search.toLowerCase();
        templates = templates.filter((t) => t.title.toLowerCase().includes(lowerQuery));
      }

      return ok(templates);
    },

    async get(id: RecurringId): Promise<Result<RecurringTemplate>> {
      const doc = catalog.doc();
      if (!doc) return err(notFound("recurring template", id));

      const template = doc.recurringTemplates.find((t) => t.id === id);
      if (!template) return err(notFound("recurring template", id));

      return ok(cloneTemplate(template));
    },

    async update(id: RecurringId, input: UpdateRecurringInput): Promise<Result<RecurringTemplate>> {
      const validationErr = validateUpdateRecurringInput(input);
      if (validationErr) return err(validationErr);

      const doc = catalog.doc();
      if (!doc) return err(notFound("recurring template", id));

      const index = doc.recurringTemplates.findIndex((t) => t.id === id);
      if (index === -1) return err(notFound("recurring template", id));

      // If changing project, verify it exists
      if (input.projectId !== undefined) {
        const project = doc.projects.find((p) => p.id === input.projectId);
        if (!project) return err(notFound("project", input.projectId));
      }

      const current = doc.recurringTemplates[index];
      const scheduleChanged =
        (input.schedule !== undefined && input.schedule !== current.schedule) ||
        (input.timezone !== undefined && input.timezone !== current.timezone);
      const resuming = current.paused && input.paused === false;
      let next: string | undefined;
      if (scheduleChanged || resuming) {
        const revised = {
          schedule: input.schedule ?? current.schedule,
          startDate: current.startDate,
          timezone: input.timezone ?? current.timezone,
          endDate: input.endDate ?? current.endDate,
        };
        next = dueOnOrAfter(revised, todayInTimezone(revised.timezone));
        if (!next) return err(noRemainingOccurrence());
      }

      catalog.change((doc) => {
        const t = doc.recurringTemplates[index];
        if (input.title !== undefined) t.title = input.title.trim();
        if (input.description !== undefined) t.description = input.description;
        if (input.projectId !== undefined) t.projectId = input.projectId;
        if (input.labels !== undefined) t.labels = input.labels;
        if (input.priority !== undefined) t.priority = input.priority;
        if (input.schedule !== undefined) t.schedule = input.schedule;
        if (input.timezone !== undefined) t.timezone = input.timezone;
        if (input.endDate !== undefined) t.endDate = input.endDate;
        if (input.missPolicy !== undefined) t.missPolicy = input.missPolicy;
        if (input.paused !== undefined) t.paused = input.paused;
        if (next) recordCalendarDate(t, next, scheduleChanged);
        t.updatedAt = new Date().toISOString();
      });

      const result = catalog.doc()!.recurringTemplates[index];
      return ok(cloneTemplate(result));
    },

    async delete(id: RecurringId): Promise<Result<void>> {
      const doc = catalog.doc();
      if (!doc) return err(notFound("recurring template", id));

      const index = doc.recurringTemplates.findIndex((t) => t.id === id);
      if (index === -1) return err(notFound("recurring template", id));

      catalog.change((doc) => {
        doc.recurringTemplates.splice(index, 1);
      });

      return ok(undefined);
    },

    async pause(id: RecurringId): Promise<Result<RecurringTemplate>> {
      const doc = catalog.doc();
      if (!doc) return err(notFound("recurring template", id));

      const index = doc.recurringTemplates.findIndex((t) => t.id === id);
      if (index === -1) return err(notFound("recurring template", id));

      catalog.change((doc) => {
        doc.recurringTemplates[index].paused = true;
        doc.recurringTemplates[index].updatedAt = new Date().toISOString();
      });

      return ok(cloneTemplate(catalog.doc()!.recurringTemplates[index]));
    },

    async resume(id: RecurringId): Promise<Result<RecurringTemplate>> {
      const doc = catalog.doc();
      if (!doc) return err(notFound("recurring template", id));

      const index = doc.recurringTemplates.findIndex((t) => t.id === id);
      if (index === -1) return err(notFound("recurring template", id));

      const template = doc.recurringTemplates[index];
      const next = dueOnOrAfter(template, todayInTimezone(template.timezone));
      if (!next) return err(noRemainingOccurrence());

      catalog.change((doc) => {
        doc.recurringTemplates[index].paused = false;
        recordCalendarDate(doc.recurringTemplates[index], next);
        doc.recurringTemplates[index].updatedAt = new Date().toISOString();
      });

      return ok(cloneTemplate(catalog.doc()!.recurringTemplates[index]));
    },

    async upcoming(options?: {
      templateId?: RecurringId;
      days?: number;
    }): Promise<Result<UpcomingOccurrence[]>> {
      const doc = catalog.doc();
      if (!doc) return ok([]);

      const days = options?.days ?? 14;
      const results: UpcomingOccurrence[] = [];

      const templates = options?.templateId
        ? doc.recurringTemplates.filter((t) => t.id === options.templateId)
        : doc.recurringTemplates.filter((t) => !t.paused);

      for (const template of templates) {
        const today = todayInTimezone(template.timezone);
        const endDate = shiftDate(today, days);
        const effectiveEnd =
          template.endDate && template.endDate < endDate ? template.endDate : endDate;

        const dates = nextOccurrences(
          template.schedule,
          template.startDate,
          template.timezone,
          today,
          days + 1, // request more than needed, we'll filter by date
          effectiveEnd,
        );

        for (const date of dates) {
          if (date > endDate) break;
          results.push({
            templateId: template.id,
            title: template.title,
            date,
            projectId: template.projectId,
            priority: template.priority,
            schedule: describeSchedule(template.schedule),
          });
        }
      }

      // Sort by date
      results.sort((a, b) => a.date.localeCompare(b.date));

      return ok(results);
    },

    async generate(templateId: RecurringId, date: string): Promise<Result<Task>> {
      const doc = catalog.doc();
      if (!doc) return err(notFound("recurring template", templateId));

      const template = doc.recurringTemplates.find((t) => t.id === templateId);
      if (!template) return err(notFound("recurring template", templateId));

      // Validate the date is a valid occurrence
      if (
        !isScheduledDate(
          template.schedule,
          template.startDate,
          template.timezone,
          date,
          template.endDate,
        )
      ) {
        return err(validationError("date", `${date} is not a valid occurrence for this template`));
      }

      // Generate the task with deterministic ID
      const dates = occurrenceDates(template, date);
      const result = await generateTaskFromTemplate(template, dates, catalog, taskNs, "manual");
      if (result.ok) return result;
      // A sync may have replaced the list or supplied the task during insertion.
      // Retry only the lookup; never issue a second write on an uncertain result.
      const ids = dates.map((day) => generateScheduledTaskId(template.id, day));
      const existing = await findGeneratedTask(ids, catalog, taskNs);
      return existing ? ok(existing) : result;
    },

    async process(): Promise<Result<Task[]>> {
      return processRecurringTemplates(catalog, taskNs);
    },
  };
}

// ============================================================================
// Upcoming occurrence type
// ============================================================================

export interface UpcomingOccurrence {
  templateId: RecurringId;
  title: string;
  date: string;
  projectId: ProjectId;
  priority: string;
  schedule: string;
}

// ============================================================================
// Task generation from templates
// ============================================================================

function hasLegacyIds(template: StoredTemplate): boolean {
  return template.legacyOccurrenceIds === true || template.calendarNextDue !== template.nextDue;
}

function recordCalendarDate(template: StoredTemplate, date: string, scheduleChanged = false) {
  if (scheduleChanged) delete template.legacyOccurrenceIds;
  else if (hasLegacyIds(template) && !template.legacyOccurrenceIds)
    template.legacyOccurrenceIds = true;
  if (template.nextDue !== date) template.nextDue = date;
  template.calendarNextDue = date;
}

function occurrenceDates(template: StoredTemplate, date: string): [string, ...string[]] {
  if (!hasLegacyIds(template)) return [date];
  const { schedule, startDate, timezone } = template;
  // A shifted date that is itself scheduled has its own identity. Never
  // collapse two valid adjacent weekdays into a single task.
  const aliases = legacyOccurrenceDates(schedule, startDate, timezone, date).filter(
    (old) => old !== date && !isScheduledDate(schedule, startDate, timezone, old),
  );
  return [date, ...aliases];
}

async function findGeneratedTask(
  taskIds: TaskId[],
  catalog: DocHandle<CatalogDocument>,
  taskNs: ReturnType<typeof createTaskNamespace>,
): Promise<Task | undefined> {
  for (const [projectId, docId] of Object.entries(catalog.doc()?.taskListDocIds ?? {})) {
    const handle = await taskNs._repo.find<TaskListDocument>(docId as DocumentId);
    if (catalog.doc()?.taskListDocIds[projectId] !== docId) continue;
    const existing = handle.doc()?.tasks.find((task) => taskIds.includes(task.id));
    if (existing) return existing;
  }
}

// Only a confirmed skip or concurrent insertion permits advancement without a task.
const occurrenceHandled = validationError("occurrence", "Occurrence was already handled");

async function generateTaskFromTemplate(
  template: RecurringTemplate,
  dates: [string, ...string[]],
  catalog: DocHandle<CatalogDocument>,
  taskNs: ReturnType<typeof createTaskNamespace>,
  mode: "manual" | "automatic",
): Promise<Result<Task>> {
  const taskIds = dates.map((day) => generateScheduledTaskId(template.id, day));
  const searched = catalog.doc()?.taskListDocIds ?? {};

  // A deletion can sync during either the lookup or the task-list load.
  // Check again synchronously at insertion, not just against the pass's snapshot.
  function checkOccurrence(list?: TaskListDocument): Result<void> {
    const live = catalog.doc();
    const current = live?.recurringTemplates.find((row) => row.id === template.id);
    if (
      !current ||
      current.updatedAt !== template.updatedAt ||
      (mode === "automatic" && (current.paused || current.nextDue !== template.nextDue))
    ) {
      return err(validationError("occurrence", "The template changed during generation"));
    }
    // A detached list cannot prove either presence or absence. Allow only
    // the new destination list created and verified by the insertion path.
    const mapped = live?.taskListDocIds ?? {};
    if (
      Object.keys(searched).some((id) => searched[id] !== mapped[id]) ||
      Object.keys(mapped).some((id) => !searched[id] && !(list && id === template.projectId))
    ) {
      return err(validationError("occurrence", "Task lists changed during generation"));
    }
    if (
      list?.tasks.some((task) => taskIds.includes(task.id)) ||
      (mode === "automatic" &&
        dates.some(
          (day, i) => current.skippedDates.includes(day) || current[`skippedTask:${taskIds[i]}`],
        ))
    ) {
      return err(occurrenceHandled);
    }
    return ok(undefined);
  }

  const before = checkOccurrence();
  if (!before.ok) return before;
  const existing = await findGeneratedTask(taskIds, catalog, taskNs);
  const after = checkOccurrence();
  if (!after.ok) return after;
  if (existing) return ok(existing);

  // Create the task
  const input: CreateTaskInput = {
    title: template.title,
    projectId: template.projectId,
    priority: template.priority,
    labels: [...template.labels],
    scheduledDate: dates[0],
    description: template.description,
  };

  const result = await taskNs.create(input, taskIds[0], template.id, checkOccurrence);
  if (!result.ok) return result;

  return ok(result.value);
}

/**
 * Process all due recurring templates — called by the scheduling framework.
 * `accumulate` generates all missed occurrences, while `rollForward`
 * represents only the latest due occurrence.
 */
async function processRecurringTemplates(
  catalog: DocHandle<CatalogDocument>,
  taskNs: ReturnType<typeof createTaskNamespace>,
): Promise<Result<Task[]>> {
  const doc = catalog.doc();
  if (!doc) return ok([]);

  const created: Task[] = [];

  for (const template of doc.recurringTemplates) {
    // Older engines could cache Saturday for a Sunday rule. Repair from the
    // stored cursor, not today, so missed occurrences remain available.
    if (validateTimezone(template.timezone)) continue;
    const today = todayInTimezone(template.timezone);
    const firstDue = await alignedNextDue(template, today, catalog, taskNs);
    if (!firstDue) continue;
    if (template.paused || firstDue > today) {
      saveNextDue(catalog, template, firstDue);
      continue;
    }

    // Both policies advance only past handled occurrences. A failed insert
    // leaves the pending date available for retry, without blocking other templates.
    let currentNextDue =
      getMissPolicy(template) === "rollForward"
        ? latestDueOccurrenceOnOrBefore(template, firstDue, today)
        : firstDue;
    while (currentNextDue <= today) {
      const dates = occurrenceDates(template, currentNextDue);
      const result = await generateTaskFromTemplate(template, dates, catalog, taskNs, "automatic");
      if (result.ok) created.push(result.value);
      else if (result.error !== occurrenceHandled) break;

      const next = nextOccurrence(
        template.schedule,
        template.startDate,
        template.timezone,
        currentNextDue,
        template.endDate,
      );
      if (!next) break;
      currentNextDue = next;
    }

    saveNextDue(catalog, template, currentNextDue);
  }

  return ok(created);
}

/**
 * Register the recurring template processor with the scheduling framework.
 * Called once during module initialization.
 */
export function registerRecurringProcessor(catalog: DocHandle<CatalogDocument>, repo: Repo): void {
  const taskNs = createTaskNamespace(catalog, repo);

  registerProcessor("recurring", async () => {
    const result = await processRecurringTemplates(catalog, taskNs);
    return result.ok ? result.value.length : 0;
  });
}

/**
 * Remember a deleted occurrence by date or, if it was moved, by its original task ID.
 * Called when a generated task is deleted.
 */
export function addToSkipList(
  catalog: DocHandle<CatalogDocument>,
  templateId: string,
  date: string | undefined,
  taskId: TaskId,
): void {
  const doc = catalog.doc();
  if (!doc) return;

  const index = doc.recurringTemplates.findIndex((t) => t.id === templateId);
  if (index === -1) return;

  // Never skip a moved task's destination. It can be another genuine occurrence.
  // Separate keys let concurrent deletions merge without initializing a shared list.
  if (!date || generateScheduledTaskId(templateId, date) !== taskId) {
    catalog.change((doc) => {
      doc.recurringTemplates[index][`skippedTask:${taskId}`] = true;
    });
  } else if (!doc.recurringTemplates[index].skippedDates.includes(date)) {
    catalog.change((doc) => {
      doc.recurringTemplates[index].skippedDates.push(date);
    });
  }
}

// ============================================================================
// Helpers
// ============================================================================

function noRemainingOccurrence() {
  return validationError("schedule", "The schedule has no occurrences today or later.");
}

function dueOnOrAfter(
  template: Pick<RecurringTemplate, "schedule" | "startDate" | "timezone" | "endDate">,
  date: string,
): string | undefined {
  const { schedule, startDate, timezone, endDate } = template;
  return nextOccurrences(schedule, startDate, timezone, date, 1, endDate)[0];
}

async function alignedNextDue(
  template: StoredTemplate,
  today: string,
  catalog: DocHandle<CatalogDocument>,
  taskNs: ReturnType<typeof createTaskNamespace>,
): Promise<string | undefined> {
  const { nextDue, startDate, timezone, schedule, endDate } = template;
  const forward = dueOnOrAfter(template, nextDue);
  // Never reinterpret a freshly advanced Monday as a legacy Sunday,
  // even if Sunday's task has since been unscheduled and deleted.
  if (template.calendarNextDue === nextDue) return forward;

  const previous = shiftDate(nextDue, -1);
  // A valid cursor may still mask a pending Sunday if Monday is also scheduled.
  // Never infer historical backlog from an otherwise valid cursor.
  if (
    forward === nextDue &&
    (previous < today || template.skippedDates.includes(previous) || !/(?:^|;)BY/i.test(schedule))
  ) {
    return nextDue;
  }

  // Only rewind when the old fixed UTC hour reproduces that exact shift.
  if (
    !isScheduledDate(schedule, startDate, timezone, previous, endDate) ||
    !legacyOccurrenceDates(schedule, startDate, timezone, previous).includes(nextDue)
  )
    return forward;

  if (
    forward === nextDue &&
    (await findGeneratedTask([generateScheduledTaskId(template.id, previous)], catalog, taskNs))
  ) {
    return nextDue;
  }
  return previous;
}

function saveNextDue(
  catalog: DocHandle<CatalogDocument>,
  template: StoredTemplate,
  nextDue: string,
): void {
  // Repairing Sunday and advancing to Monday can finish on the original date.
  if (nextDue === template.nextDue && template.calendarNextDue === nextDue) return;
  catalog.change((doc) => {
    // Task generation can yield while another client edits or deletes a template.
    const current = doc.recurringTemplates.find((item) => item.id === template.id);
    if (
      current &&
      current.nextDue === template.nextDue &&
      current.updatedAt === template.updatedAt
    ) {
      recordCalendarDate(current, nextDue);
    }
  });
}

function getMissPolicy(template: RecurringTemplate): "accumulate" | "rollForward" {
  return template.missPolicy ?? "accumulate";
}

function latestDueOccurrenceOnOrBefore(
  template: RecurringTemplate,
  firstDue: string,
  today: string,
): string {
  let latestDue = firstDue;

  while (true) {
    const next = nextOccurrence(
      template.schedule,
      template.startDate,
      template.timezone,
      latestDue,
      template.endDate,
    );

    if (!next || next > today) return latestDue;
    latestDue = next;
  }
}

function cloneTemplate(t: RecurringTemplate): RecurringTemplate {
  return {
    id: t.id,
    title: t.title,
    description: t.description,
    projectId: t.projectId,
    labels: [...t.labels],
    priority: t.priority,
    schedule: t.schedule,
    timezone: t.timezone,
    startDate: t.startDate,
    endDate: t.endDate,
    nextDue: t.nextDue,
    missPolicy: t.missPolicy,
    skippedDates: [...t.skippedDates],
    paused: t.paused,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

function shiftDate(dateStr: string, days: number): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
