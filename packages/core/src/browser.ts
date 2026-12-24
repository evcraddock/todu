/**
 * Browser-safe exports from @todu/core.
 *
 * Excludes modules that depend on Node.js APIs:
 * - config.ts (node:os, node:path)
 * - schedule.ts (node:crypto)
 * - validation.ts (imports schedule.ts)
 *
 * Use this entry point in Electron renderer and other browser contexts.
 */

export * from "./constants.js";
export {
  DEFAULT_LIFE_CATEGORIES,
  isQuarterReviewComplete,
  type LifeCategory,
  parseLifeCategories,
  WEEKLY_RATINGS,
  type WeeklyRating,
  type WeekPlanInput,
  type WeekReviewReport,
} from "./planning.js";
export * from "./schema.js";
export * from "./sync-provider.js";
export * from "./types.js";
