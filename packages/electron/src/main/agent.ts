import { randomUUID } from "node:crypto";
import type { Api, Model } from "@earendil-works/pi-ai";
import { createHabitId, createProjectId, createRecurringId, createTaskId } from "@todu/core";
import type { Todu } from "@todu/engine";
import type { BrowserWindow } from "electron";
import { ipcMain } from "electron";
import { DurableAgentWorker } from "./durable-agent-worker.js";
import { models } from "./models.js";
import { loadOAuthCredentials, OAUTH_PROVIDER_ALIASES } from "./oauth.js";
import { loadSettings } from "./settings.js";
import { createToduTools } from "./tools.js";

// ============================================================================
// System Prompt
// ============================================================================

const TODU_SYSTEM_PROMPT = `You are a task management assistant for todu. You help plan, organize, and reason about work.

You have access to tools for managing tasks, projects, habits, recurring tasks, labels, and notes. Use them to:
- Answer questions about current work status
- Create and organize tasks
- Break features into subtasks
- Track habit consistency
- Suggest priorities and next actions
- Add notes and comments

You do NOT have access to the file system, code, or terminal. For coding work, the user works with a separate coding agent in the terminal.

## Data Model

- **Projects** contain tasks. Each project has a status (active/done/canceled) and priority.
- **Tasks** have a title, status (active/inprogress/waiting/done/canceled), priority (low/medium/high), optional due date, scheduled date, labels, and description.
- **Labels** are tags that can be applied to tasks.
- **Habits** are recurring check-in items with streaks (e.g., "Exercise daily").
- **Recurring tasks** generate tasks on a schedule (e.g., "Weekly review every Friday").
- **Notes** are freeform text, optionally attached to a task, project, or habit.

## Guidelines

- Be concise and direct
- When listing items, format them clearly
- When creating tasks, confirm what was created
- Suggest next actions when appropriate
- If asked about something outside your capabilities, say so clearly

## Tool Usage

- **Always use tool filter parameters** when the user specifies criteria. For example, if the user asks for "inprogress tasks", call list_tasks with status: "inprogress" — do NOT fetch all tasks and filter in your response.
- When the user asks for multiple statuses (e.g., "active or inprogress"), pass them as an array: status: ["active", "inprogress"].
- The UI updates based on the filter parameters you pass to tools. If you don't pass filters, the UI won't reflect the user's intent.`;

// ============================================================================
// Model Resolution
// ============================================================================

/**
 * Resolve a model, preferring an OAuth-connected alias provider when available.
 *
 * Example: if provider is "openai" and modelId is "gpt-5.1", but the user has
 * OAuth credentials for "openai-codex" and the model also exists there, return
 * the "openai-codex" variant (which uses the correct chatgpt.com base URL).
 */
export function resolveModel(
  provider: string,
  modelId: string,
  deps: {
    aliases: Record<string, string[]>;
    hasOAuthCreds: (providerId: string) => boolean;
    getModelFn: (provider: string, modelId: string) => Model<Api> | undefined;
  } = {
    aliases: OAUTH_PROVIDER_ALIASES,
    hasOAuthCreds: (id) => loadOAuthCredentials(id) !== null,
    getModelFn: (provider, modelId) => models.getModel(provider, modelId),
  },
): Model<Api> | undefined {
  // A directly connected provider takes precedence over its legacy aliases.
  if (deps.hasOAuthCreds(provider)) {
    const directModel = deps.getModelFn(provider, modelId);
    if (directModel) return directModel;
  }

  // Check if an OAuth alias provider has credentials and the model
  const providerAliases = deps.aliases[provider];
  if (providerAliases) {
    for (const alias of providerAliases) {
      if (deps.hasOAuthCreds(alias)) {
        const aliasModel = deps.getModelFn(alias, modelId);
        if (aliasModel) return aliasModel;
      }
    }
  }

  // Fall through to direct lookup
  return deps.getModelFn(provider, modelId);
}

// ============================================================================
// Agent Setup
// ============================================================================

let worker: DurableAgentWorker | null = null;

// ============================================================================
// Focused Entity Context
// ============================================================================

export type FocusedEntityType = "task" | "project" | "habit" | "recurring";

export interface FocusedEntity {
  entityType: FocusedEntityType;
  entityId: string;
}

let focusedEntity: FocusedEntity | null = null;
let previousFocusedEntity: FocusedEntity | null = null;
let focusGeneration = 0;

export function buildSystemPrompt(focused: FocusedEntity | null, entityData?: string): string {
  if (!focused || !entityData) return TODU_SYSTEM_PROMPT;

  return `${TODU_SYSTEM_PROMPT}

## Currently Focused ${focused.entityType.charAt(0).toUpperCase() + focused.entityType.slice(1)}

The user is currently viewing this ${focused.entityType}. When they say "this", "it", or refer to the current ${focused.entityType} without specifying an ID, use ID "${focused.entityId}".

${entityData}`;
}

async function loadEntityData(todu: Todu, entity: FocusedEntity): Promise<string | undefined> {
  switch (entity.entityType) {
    case "task": {
      const result = await todu.task.get(createTaskId(entity.entityId));
      if (!result.ok) return undefined;
      const t = result.value;
      return `\`\`\`json
${JSON.stringify({ id: t.id, title: t.title, status: t.status, priority: t.priority, description: t.description, labels: t.labels, dueDate: t.dueDate, projectId: t.projectId }, null, 2)}
\`\`\``;
    }
    case "project": {
      const result = await todu.project.get(createProjectId(entity.entityId));
      if (!result.ok) return undefined;
      const p = result.value;
      return `\`\`\`json
${JSON.stringify({ id: p.id, name: p.name, status: p.status, priority: p.priority, description: p.description }, null, 2)}
\`\`\``;
    }
    case "habit": {
      const result = await todu.habit.get(createHabitId(entity.entityId));
      if (!result.ok) return undefined;
      const h = result.value;
      return `\`\`\`json
${JSON.stringify({ id: h.id, title: h.title, paused: h.paused, schedule: h.schedule, projectId: h.projectId, description: h.description }, null, 2)}
\`\`\``;
    }
    case "recurring": {
      const result = await todu.recurring.get(createRecurringId(entity.entityId));
      if (!result.ok) return undefined;
      const r = result.value;
      return `\`\`\`json
${JSON.stringify({ id: r.id, title: r.title, paused: r.paused, schedule: r.schedule, priority: r.priority, projectId: r.projectId, description: r.description }, null, 2)}
\`\`\``;
    }
    default:
      return undefined;
  }
}

/**
 * Keep the renderer’s IPC contract and daemon tools; the worker owns each
 * conversation and the durable turn. Credentials and tool execution stay here.
 */
export function setupAgent(todu: Todu, mainWindow: BrowserWindow): void {
  const tools = createToduTools(todu, mainWindow);
  const settings = loadSettings();
  let model = resolveModel(settings.provider, settings.modelId);
  let instructions = TODU_SYSTEM_PROMPT;
  let conversationId: number | undefined;
  let activeTurn: Promise<void> | undefined;
  let cancellation = 0;
  let disposed = false;
  const emit = (event: object) => {
    if (!disposed && !mainWindow.isDestroyed())
      mainWindow.webContents.send("todu:agent:event", event);
  };

  const getWorker = () => {
    if (disposed) throw new Error("Todu’s assistant is unavailable.");
    if (!worker?.isAvailable) {
      conversationId = undefined;
      worker = new DurableAgentWorker(tools, emit);
    }
    return worker;
  };

  const abortTurn = async () => {
    cancellation++;
    if (worker?.isAvailable && conversationId !== undefined) {
      await worker.request("abort", { id: conversationId });
    }
  };

  const clear = async () => {
    await abortTurn();
    await activeTurn?.catch(() => {});
    if (worker?.isAvailable && conversationId !== undefined) {
      await worker.request("clear", { id: conversationId });
    } else {
      conversationId = undefined;
    }
    emit({ type: "messages_cleared" });
  };

  const updateContext = async () => {
    const generation = ++focusGeneration;
    const focused = focusedEntity;
    const data = focused ? await loadEntityData(todu, focused) : undefined;
    if (!disposed && generation === focusGeneration) {
      instructions = buildSystemPrompt(focused, data);
    }
  };

  ipcMain.handle("todu:agent:send", async (_event, message: string) => {
    if (!model || !models.getModel(model.provider, model.id)) {
      throw new Error("The selected model is unavailable. Choose an available model in Settings.");
    }
    if (activeTurn) throw new Error("The assistant is already responding.");
    const runtime = getWorker();
    const selectedModel = model;
    const generation = cancellation;
    const turn = async () => {
      emit({ type: "agent_start" });
      try {
        const ref = await runtime.registerModel(selectedModel);
        if (generation !== cancellation) return;
        if (conversationId === undefined) {
          conversationId = await runtime.request<number>("create", {
            workflow: "chat",
            model: ref,
            instructions,
          });
        } else {
          await runtime.request("configure", {
            id: conversationId,
            change: { model: ref, instructions },
          });
        }
        if (generation !== cancellation) return;
        const result = await runtime.request<{ status: string; reason?: string; detail?: string }>(
          "send",
          { id: conversationId, requestId: randomUUID(), content: message },
        );
        if (generation === cancellation && result.status !== "done") {
          throw new Error(
            typeof result.detail === "string"
              ? result.detail
              : "The assistant did not finish its reply.",
          );
        }
      } finally {
        emit({ type: "agent_end" });
      }
    };
    activeTurn = turn();
    try {
      await activeTurn;
    } finally {
      activeTurn = undefined;
    }
  });

  ipcMain.handle("todu:agent:abort", abortTurn);
  ipcMain.handle("todu:agent:clear", clear);

  const modelLabel = () => model?.name ?? model?.id ?? null;
  ipcMain.handle("todu:agent:model-label", modelLabel);
  ipcMain.handle("todu:agent:set-model", (_event, provider: string, modelId: string) => {
    const next = resolveModel(provider, modelId);
    if (!next)
      throw new Error(
        `Model ${provider}/${modelId} is unavailable. Choose an available model in Settings.`,
      );
    model = next;
    if (!mainWindow.isDestroyed())
      mainWindow.webContents.send("todu:agent:model-changed", modelLabel());
  });

  ipcMain.handle(
    "todu:agent:focus-entity",
    async (_event, entityType: string, entityId: string) => {
      const validTypes: FocusedEntityType[] = ["task", "project", "habit", "recurring"];
      if (!validTypes.includes(entityType as FocusedEntityType)) return;
      const previous = previousFocusedEntity;
      const next = { entityType: entityType as FocusedEntityType, entityId };
      focusedEntity = next;
      previousFocusedEntity = next;
      const update = updateContext();
      if (previous && (previous.entityType !== entityType || previous.entityId !== entityId)) {
        await clear();
      }
      await update;
    },
  );

  ipcMain.handle("todu:agent:clear-focused-entity", async () => {
    focusedEntity = null;
    await updateContext();
  });

  disposeAgent = () => {
    disposed = true;
    cancellation++;
    worker?.close();
    worker = null;
  };
}

let disposeAgent: (() => void) | undefined;

/**
 * Clean up the agent and remove IPC handlers.
 * Call this during app shutdown.
 */
export function teardownAgent(): void {
  disposeAgent?.();
  disposeAgent = undefined;

  ipcMain.removeHandler("todu:agent:send");
  ipcMain.removeHandler("todu:agent:abort");
  ipcMain.removeHandler("todu:agent:clear");
  ipcMain.removeHandler("todu:agent:set-model");
  ipcMain.removeHandler("todu:agent:model-label");
  ipcMain.removeHandler("todu:agent:focus-entity");
  ipcMain.removeHandler("todu:agent:clear-focused-entity");

  focusedEntity = null;
  previousFocusedEntity = null;
  focusGeneration = 0;
}
