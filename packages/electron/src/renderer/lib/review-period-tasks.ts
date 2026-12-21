import type { Task } from "@todu/core/browser";

export function matchesReviewWeek(
  task: Pick<Task, "scheduledDate" | "status" | "updatedAt">,
  weekStart: string,
  weekEnd: string,
): boolean {
  const inWeek = (date: string) => date >= weekStart && date <= weekEnd;
  if (task.scheduledDate && inWeek(task.scheduledDate)) return true;
  if (task.status !== "done" && task.status !== "canceled") return false;

  // Use the same local calendar as the period picker. updatedAt is a proxy,
  // not a separate completion or cancellation timestamp.
  const edited = new Date(task.updatedAt);
  if (!Number.isFinite(edited.getTime())) return false;
  const date = [edited.getFullYear(), edited.getMonth() + 1, edited.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
  return inWeek(date);
}
