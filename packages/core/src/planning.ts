export interface QuarterPlanGoal {
  id: string;
  name: string;
  outcome: string;
  success: string;
}

export interface QuarterPlanInput {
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
