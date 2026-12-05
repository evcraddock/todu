import type { Actor, IntegrationBinding, Note, Project, Task, TaskWithDetail } from "@todu/core";

type Request = <T>(method: string, params?: Record<string, unknown>) => Promise<T>;

export async function panelData(
  repo: { provider: string; targetRef: string },
  request: Request,
  taskId?: string,
) {
  const bindings = await request<IntegrationBinding[]>("integration.list", {
    filter: { provider: repo.provider },
  });
  const matches = bindings.filter(
    (b) =>
      b.targetKind === "repository" &&
      b.provider === repo.provider &&
      b.targetRef === repo.targetRef,
  );
  if (!matches.length)
    throw new Error(`No Todu project registered for ${repo.provider}:${repo.targetRef}.`);
  if (matches.length !== 1) throw new Error(`Multiple Todu bindings match ${repo.targetRef}.`);
  const projectId = matches[0].projectId;
  if (taskId) {
    const task = await request<TaskWithDetail>("task.get", { id: taskId });
    if (task.projectId !== projectId) throw new Error("Task no longer belongs to this project.");
    const [notes, actors] = await Promise.all([
      request<Note[]>("note.list", { filter: { entityType: "task", entityId: taskId } }),
      request<Actor[]>("actor.list"),
    ]);
    const names = new Map(actors.map((a) => [a.id, a.displayName]));
    return {
      title: task.title,
      status: task.status,
      description: task.description ?? "",
      approval: task.descriptionApproval?.state,
      comments: notes
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((n) => ({
          author:
            (n.authorActorId && names.get(n.authorActorId)) ||
            n.author ||
            n.authorActorId ||
            "Unknown author",
          createdAt: n.createdAt,
          content: n.content,
          approval: n.contentApproval?.state,
        })),
    };
  }
  const [project, tasks] = await Promise.all([
    request<Project>("project.get", { id: projectId }),
    request<Task[]>("task.list", {
      filter: { projectId, status: ["active", "inprogress", "waiting"] },
    }),
  ]);
  return {
    project: project.name,
    tasks: tasks
      .sort(
        (a, b) =>
          Number(b.status === "inprogress") - Number(a.status === "inprogress") ||
          a.title.localeCompare(b.title),
      )
      .map(({ id, title, status }) => ({ id, title, status })),
  };
}
