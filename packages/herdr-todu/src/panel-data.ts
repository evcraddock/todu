import { basename } from "node:path";
import type {
  Actor,
  IntegrationBinding,
  Note,
  Project,
  Task,
  TaskPriority,
  TaskStatus,
  TaskWithDetail,
} from "@todu/core";

import { isValidStatusTransition, TASK_STATUSES } from "@todu/core";
import { repositoryAt } from "./repository.js";

function statusChoices(from: TaskStatus) {
  return TASK_STATUSES.filter((to) => isValidStatusTransition(from, to));
}

type Request = <T>(method: string, params?: Record<string, unknown>) => Promise<T>;

export async function listProjects(request: Request) {
  const projects = await request<Project[]>("project.list", {});
  const seen = new Set<string>();
  const duplicateNames = new Set<string>();
  for (const { name } of projects) {
    if (seen.has(name)) duplicateNames.add(name);
    seen.add(name);
  }
  return {
    projects: projects
      .map(({ id, name, status }) => ({
        id,
        name,
        status,
        label: duplicateNames.has(name) ? `${name} · ${id}` : name,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

async function projectForFolder(cwd: string, request: Request) {
  const name = basename(cwd);
  const projects = await request<Project[]>("project.list", {});
  const named = projects.filter((project) => project.name === name);
  if (named.length === 1) return named[0].id;
  if (named.length > 1)
    throw new Error(`Multiple Todu projects are named "${name}". Choose one in Projects.`);

  const repo = await repositoryAt(cwd);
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
  return matches[0].projectId;
}

export type TaskEdit =
  | { status: TaskStatus; priority?: never }
  | { priority: TaskPriority; status?: never };

export async function editTask(request: Request, projectId: string, id: string, edit: TaskEdit) {
  const task = await request<TaskWithDetail>("task.get", { id });
  if (task.projectId !== projectId) throw new Error("Task no longer belongs to this project.");
  const updated = await request<Task>("task.update", { id, input: edit });
  return {
    id: updated.id,
    status: updated.status,
    priority: updated.priority,
    statusChoices: statusChoices(updated.status),
  };
}

export async function panelData(
  scope: { cwd: string } | { projectId: string },
  request: Request,
  taskId?: string,
  filters: { status?: TaskStatus | "all"; priority?: TaskPriority } = {},
) {
  const projectId =
    "projectId" in scope ? scope.projectId : await projectForFolder(scope.cwd, request);
  if (taskId) {
    const task = await request<TaskWithDetail>("task.get", { id: taskId });
    if (task.projectId !== projectId) throw new Error("Task no longer belongs to this project.");
    const [project, notes, actors] = await Promise.all([
      request<Project>("project.get", { id: projectId }),
      request<Note[]>("note.list", { filter: { entityType: "task", entityId: taskId } }),
      request<Actor[]>("actor.list"),
    ]);
    const names = new Map(actors.map((a) => [a.id, a.displayName]));
    return {
      projectId,
      project: project.name,
      title: task.title,
      status: task.status,
      statusChoices: statusChoices(task.status),
      priority: task.priority,
      description: task.description ?? "",
      approval: task.descriptionApproval?.state,
      comments: notes
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((n) => ({
          id: n.id,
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
      filter: {
        projectId,
        ...(filters.status === "all"
          ? {}
          : { status: filters.status ?? ["active", "inprogress", "waiting"] }),
        ...(filters.priority && { priority: filters.priority }),
      },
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
      .map(({ id, title, status, priority }) => ({ id, title, status, priority })),
  };
}
