import type { DocHandle } from "@automerge/automerge-repo/slim";
import {
  type CatalogDocument,
  DEFAULT_LIFE_CATEGORIES,
  err,
  isQuarterReviewComplete,
  ok,
  parseLifeCategories,
  type QuarterPlanInput,
  type QuarterReviewInput,
  type Result,
  storageError,
  validationError,
  WEEKLY_RATINGS,
  type WeekPlanInput,
  type WeekReviewReport,
} from "@todu/core";

import {
  type EvidenceSources,
  getQuarterEvidence,
  getWeekEvidence,
  weekBounds,
} from "./quarter-review-evidence.js";

export interface PlanningNamespace {
  getWeekPlan(period: string): Promise<Result<WeekPlanInput | null>>;
  saveWeekPlan(period: string, input: unknown): Promise<Result<null>>;
  getWeekReview(period: string): Promise<Result<WeekReviewReport | null>>;
  saveWeekReview(period: string, input: unknown): Promise<Result<null>>;
  getWeekEvidence(
    period: string,
    timezone: string,
  ): Promise<Result<Awaited<ReturnType<typeof getWeekEvidence>>>>;
  getQuarterEvidence(
    period: string,
    timezone: string,
  ): Promise<Result<Awaited<ReturnType<typeof getQuarterEvidence>>>>;
  getQuarter(period: string): Promise<Result<QuarterPlanInput | null>>;
  saveQuarter(period: string, input: unknown): Promise<Result<null>>;
  getQuarterReview(period: string): Promise<Result<QuarterReviewInput | null>>;
  saveQuarterReview(period: string, input: unknown): Promise<Result<null>>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function parsePlan(input: unknown): QuarterPlanInput | null {
  if (!isRecord(input) || !Array.isArray(input.focusProjects) || !Array.isArray(input.goals)) {
    return null;
  }
  const focusProjects: QuarterPlanInput["focusProjects"] = [];
  const goals: QuarterPlanInput["goals"] = [];
  const projectIds = new Set<string>();
  const goalIds = new Set<string>();
  for (const project of input.focusProjects) {
    if (
      !isRecord(project) ||
      !nonEmpty(project.id) ||
      !nonEmpty(project.name) ||
      projectIds.has(project.id)
    )
      return null;
    projectIds.add(project.id);
    focusProjects.push({ id: project.id, name: project.name });
  }
  for (const goal of input.goals) {
    if (
      !isRecord(goal) ||
      !nonEmpty(goal.id) ||
      !nonEmpty(goal.name) ||
      !nonEmpty(goal.outcome) ||
      typeof goal.success !== "string" ||
      goalIds.has(goal.id)
    )
      return null;
    goalIds.add(goal.id);
    goals.push({ id: goal.id, name: goal.name, outcome: goal.outcome, success: goal.success });
  }
  const lifeCategories =
    input.lifeCategories === undefined ? undefined : parseLifeCategories(input.lifeCategories);
  if (lifeCategories === null || lifeCategories?.some(({ id }) => projectIds.has(id))) return null;
  return { focusProjects, goals, ...(lifeCategories ? { lifeCategories } : {}) };
}

function planCategoryIds(plan: QuarterPlanInput) {
  if (plan.lifeCategories) return new Set(plan.lifeCategories.map(({ id }) => id));
  // Match Desktop's legacy categoriesForPlan: defaults plus non-project goals.
  const ids = new Set(DEFAULT_LIFE_CATEGORIES.map(({ id }) => id));
  const projects = new Set(plan.focusProjects.map(({ id }) => id));
  for (const { id } of plan.goals) if (!projects.has(id)) ids.add(id);
  return ids;
}

function parseReview(input: unknown): QuarterReviewInput | null {
  if (!isRecord(input) || typeof input.impression !== "string" || !Array.isArray(input.sections))
    return null;
  const sections: QuarterReviewInput["sections"] = [];
  const ids = new Set<string>();
  for (const section of input.sections) {
    if (
      !isRecord(section) ||
      !nonEmpty(section.id) ||
      !nonEmpty(section.name) ||
      typeof section.wentWell !== "string" ||
      typeof section.couldImprove !== "string" ||
      ids.has(section.id)
    )
      return null;
    ids.add(section.id);
    sections.push({
      id: section.id,
      name: section.name,
      wentWell: section.wentWell,
      couldImprove: section.couldImprove,
    });
  }
  const review: QuarterReviewInput = { impression: input.impression, sections };
  if (input.analysis !== undefined) {
    const analysis = input.analysis;
    if (
      !isRecord(analysis) ||
      !nonEmpty(analysis.markdown) ||
      !nonEmpty(analysis.promptVersion) ||
      !nonEmpty(analysis.modelId) ||
      !nonEmpty(analysis.generatedAt)
    )
      return null;
    review.analysis = {
      markdown: analysis.markdown,
      promptVersion: analysis.promptVersion,
      modelId: analysis.modelId,
      generatedAt: analysis.generatedAt,
    };
  }
  return review;
}

function parseWeekPlan(input: unknown): WeekPlanInput | null {
  if (
    !isRecord(input) ||
    typeof input.minimum !== "string" ||
    input.minimum.length > 32_000 ||
    !Array.isArray(input.taskIds) ||
    input.taskIds.length > 500 ||
    !input.taskIds.every(nonEmpty)
  )
    return null;
  const projects = parsePlan({ focusProjects: input.focusProjects, goals: [] });
  if (!projects || !Array.isArray(input.focusProjects)) return null;
  const plan: WeekPlanInput = {
    minimum: input.minimum,
    taskIds: [...new Set(input.taskIds)],
    focusProjects: projects.focusProjects,
  };
  for (const [index, project] of input.focusProjects.entries()) {
    if (project.intent === undefined) continue;
    if (typeof project.intent !== "string" || project.intent.length > 8_000) return null;
    plan.focusProjects[index].intent = project.intent;
  }
  if (input.lifeCategories !== undefined) {
    // The Settings limit applies to the current list, not intentions retained across
    // multiple list changes. Validate each entry and require unique, stable IDs.
    if (!Array.isArray(input.lifeCategories) || !input.lifeCategories.length) return null;
    const ids = new Set<string>();
    plan.lifeCategories = [];
    for (const item of input.lifeCategories) {
      const category = parseLifeCategories([item])?.[0];
      if (
        !category ||
        ids.has(category.id) ||
        typeof item.intent !== "string" ||
        item.intent.length > 8_000
      )
        return null;
      ids.add(category.id);
      plan.lifeCategories.push({ ...category, intent: item.intent });
    }
  }
  return plan;
}

function isWeekReview(input: unknown): input is WeekReviewReport {
  if (
    !isRecord(input) ||
    !nonEmpty(input.overview) ||
    typeof input.journal !== "string" ||
    (input.focusAlignment !== undefined && !nonEmpty(input.focusAlignment)) ||
    (input.lookingAhead !== undefined && !nonEmpty(input.lookingAhead)) ||
    !nonEmpty(input.modelId) ||
    !nonEmpty(input.generatedAt) ||
    !Array.isArray(input.categories) ||
    !Array.isArray(input.projects) ||
    JSON.stringify(input).length > 100_000
  )
    return false;
  return (
    input.categories.every(
      (category) =>
        isRecord(category) &&
        nonEmpty(category.id) &&
        nonEmpty(category.name) &&
        typeof category.summary === "string" &&
        WEEKLY_RATINGS.some((rating) => rating === category.rating),
    ) &&
    input.projects.every(
      (project) =>
        isRecord(project) &&
        nonEmpty(project.id) &&
        nonEmpty(project.name) &&
        typeof project.summary === "string" &&
        typeof project.taskCount === "number" &&
        Number.isInteger(project.taskCount) &&
        project.taskCount >= 0 &&
        Array.isArray(project.taskIds) &&
        project.taskIds.every(nonEmpty),
    )
  );
}

export function createPlanningNamespace(
  catalog: DocHandle<CatalogDocument>,
  flush: () => Promise<void>,
  getTodu: () => EvidenceSources,
): PlanningNamespace {
  const validPeriod = (period: string) => /^\d{4}-Q[1-4]$/.test(period);
  const validWeek = (period: string) => {
    try {
      weekBounds(period, "UTC");
      return true;
    } catch {
      return false;
    }
  };
  const invalidWeek = () => err(validationError("period", "Expected a Sunday start date"));
  const quarterSaves = new Map<string, Promise<Result<null>>>();
  return {
    async getWeekPlan(period) {
      return validWeek(period) ? ok(catalog.doc()[`weekPlan:${period}`] ?? null) : invalidWeek();
    },
    async saveWeekPlan(period, input) {
      if (!validWeek(period)) return invalidWeek();
      const plan = parseWeekPlan(input);
      if (!plan) return err(validationError("input", "Invalid weekly plan"));
      try {
        catalog.change((doc) => {
          doc[`weekPlan:${period}`] = plan;
        });
        await flush();
        return ok(null);
      } catch {
        return err(storageError("Could not save the weekly plan"));
      }
    },
    async getWeekReview(period) {
      return validWeek(period) ? ok(catalog.doc()[`weekReview:${period}`] ?? null) : invalidWeek();
    },
    async saveWeekReview(period, input) {
      if (!validWeek(period)) return invalidWeek();
      if (!isWeekReview(input)) return err(validationError("input", "Invalid weekly review"));
      try {
        catalog.change((doc) => {
          doc[`weekReview:${period}`] = input;
        });
        await flush();
        return ok(null);
      } catch {
        return err(storageError("Could not save the weekly review"));
      }
    },
    async getWeekEvidence(period, timezone) {
      try {
        weekBounds(period, timezone);
      } catch {
        return err(validationError("period", "Expected a Sunday start date and valid timezone"));
      }
      try {
        return ok(await getWeekEvidence(getTodu(), period, timezone));
      } catch {
        return err(storageError("Could not load the week’s records"));
      }
    },
    async getQuarterEvidence(period, timezone) {
      if (!validPeriod(period))
        return err(validationError("period", "Expected YYYY-Q1 through YYYY-Q4"));
      try {
        new Intl.DateTimeFormat("en", { timeZone: timezone });
      } catch {
        return err(validationError("timezone", "Expected a valid timezone"));
      }
      try {
        return ok(await getQuarterEvidence(getTodu(), period, timezone));
      } catch {
        return err(storageError("Could not load the quarter’s records"));
      }
    },
    async getQuarterReview(period) {
      if (!validPeriod(period))
        return err(validationError("period", "Expected YYYY-Q1 through YYYY-Q4"));
      return ok(catalog.doc()[`quarterReview:${period}`] ?? null);
    },
    async saveQuarterReview(period, input) {
      if (!validPeriod(period))
        return err(validationError("period", "Expected YYYY-Q1 through YYYY-Q4"));
      const review = parseReview(input);
      if (!review) return err(validationError("input", "Invalid quarterly review"));
      try {
        catalog.change((doc) => {
          doc[`quarterReview:${period}`] = review;
        });
        await flush();
        return ok(null);
      } catch {
        return err(storageError("Could not persist the quarterly review"));
      }
    },
    async getQuarter(period) {
      if (!validPeriod(period))
        return err(validationError("period", "Expected YYYY-Q1 through YYYY-Q4"));
      // Do not expose provisional membership while a save can still roll back.
      while (quarterSaves.has(period)) await quarterSaves.get(period);
      return ok(catalog.doc()[`quarterPlan:${period}`] ?? null);
    },
    async saveQuarter(period, input) {
      if (!validPeriod(period))
        return err(validationError("period", "Expected YYYY-Q1 through YYYY-Q4"));
      // A pending first save is not a finished plan. Validate the next edit only after it settles.
      const previous = quarterSaves.get(period);
      const save = () => persistQuarter(period, input);
      const pending = previous ? previous.then(save, save) : save();
      quarterSaves.set(period, pending);
      try {
        return await pending;
      } finally {
        if (quarterSaves.get(period) === pending) quarterSaves.delete(period);
      }
    },
  };

  async function persistQuarter(period: string, input: unknown): Promise<Result<null>> {
    const now = new Date();
    const currentQuarter = `${now.getFullYear()}-Q${Math.floor(now.getMonth() / 3) + 1}`;
    const current = catalog.doc();
    const key = `quarterPlan:${period}` as const;
    const existing = current[key];
    if (
      period < currentQuarter &&
      existing &&
      isQuarterReviewComplete(current[`quarterReview:${period}`])
    ) {
      return err(
        validationError(
          "period",
          "This quarter has ended and been reviewed. Its plan is read-only.",
        ),
      );
    }
    const plan = parsePlan(input);
    if (!plan) return err(validationError("input", "Invalid quarterly plan"));
    // A stale editor must not replace the first saved category list. Order may change.
    if (existing) {
      const savedIds = planCategoryIds(existing);
      const nextIds = planCategoryIds(plan);
      if (
        (existing.lifeCategories && !plan.lifeCategories) ||
        savedIds.size !== nextIds.size ||
        [...savedIds].some((id) => !nextIds.has(id))
      ) {
        return err(
          validationError(
            "lifeCategories",
            "A finished plan’s categories cannot be added or removed.",
          ),
        );
      }
    }
    let written: QuarterPlanInput | undefined;
    try {
      catalog.change((doc) => {
        doc[key] = plan;
      });
      written = catalog.doc()[key];
      await flush();
      return ok(null);
    } catch {
      // A failed first save must not freeze the draft. Never undo a concurrent replacement.
      if (!existing && written && catalog.doc()[key] === written) {
        catalog.change((doc) => {
          delete doc[key];
        });
      }
      return err(storageError("Could not persist the quarterly plan"));
    }
  }
}
