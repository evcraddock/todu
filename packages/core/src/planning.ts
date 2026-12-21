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
