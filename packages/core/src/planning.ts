export interface QuarterPlanGoal {
  id: string;
  name: string;
  outcome: string;
  success: string;
}

export interface LifeCategory {
  id: string;
  name: string;
}

export const DEFAULT_LIFE_CATEGORIES: readonly LifeCategory[] = [
  { id: "music", name: "Music" },
  { id: "family", name: "Family" },
  { id: "work", name: "Work" },
  { id: "education", name: "Education" },
  { id: "health", name: "Health" },
  { id: "finance", name: "Finance" },
];

export function parseLifeCategories(value: unknown): LifeCategory[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 24) return null;
  const ids = new Set<string>();
  const names = new Set<string>();
  const categories: LifeCategory[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const { id, name } = item as Record<string, unknown>;
    if (
      typeof id !== "string" ||
      !/^[a-z0-9][a-z0-9-]{0,79}$/.test(id) ||
      typeof name !== "string" ||
      name.trim().length < 1 ||
      name.trim().length > 60 ||
      ids.has(id) ||
      names.has(name.trim().toLowerCase())
    )
      return null;
    ids.add(id);
    names.add(name.trim().toLowerCase());
    categories.push({ id, name: name.trim() });
  }
  return categories;
}

export interface QuarterPlanInput {
  lifeCategories?: LifeCategory[];
  focusProjects: { id: string; name: string }[];
  goals: QuarterPlanGoal[];
}

export interface QuarterReviewAnalysis {
  markdown: string;
  promptVersion: string;
  modelId: string;
  generatedAt: string;
}

export interface QuarterReviewInput {
  analysis?: QuarterReviewAnalysis;
  impression: string;
  sections: {
    id: string;
    name: string;
    wentWell: string;
    couldImprove: string;
  }[];
}

/** Saved reflections are still a draft until the review analysis has been saved. */
export function isQuarterReviewComplete(review: QuarterReviewInput | null | undefined): boolean {
  return Boolean(review?.analysis?.markdown.trim());
}

export interface QuarterGoalChatInput {
  quarter: string;
  section: string;
  draft?: { outcome: string; success: string };
  previousGoal?: { outcome: string; success: string };
  previousReflection?: { wentWell: string; couldImprove: string };
  previousAssessment?: string;
  messages: { role: "user" | "assistant"; text: string }[];
}

export interface QuarterGoalChatReply {
  reply: string;
  goal?: string;
  signOfProgress?: string;
}
