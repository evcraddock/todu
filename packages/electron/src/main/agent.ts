import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Api, Model } from "@earendil-works/pi-ai";
import {
  createHabitId,
  createProjectId,
  createRecurringId,
  createTaskId,
  type PlanningChatInput,
  parseLifeCategories,
  type QuarterGoalChatReply,
  type QuarterReviewAnalysis,
  WEEKLY_RATINGS,
  type WeeklyPlanAdjustment,
  type WeekReviewReport,
} from "@todu/core";
import type { Todu } from "@todu/engine";
import type { BrowserWindow } from "electron";
import { app, ipcMain } from "electron";
import { loadElectronConfig } from "./config.js";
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

  const activeGoalChats = new Map<string, { cancelled: boolean; runtime?: DurableAgentWorker }>();
  ipcMain.handle("todu:planning:abort-goal-chat", async (_event, requestId: string) => {
    const job = activeGoalChats.get(requestId);
    if (!job || job.cancelled) return;
    job.cancelled = true;
    if (job.runtime?.isAvailable) await job.runtime.request("abort-goal-chat", { requestId });
  });

  ipcMain.handle(
    "todu:planning:goal-chat",
    async (
      _event,
      input: PlanningChatInput,
      requestId: string,
    ): Promise<QuarterGoalChatReply | null> => {
      if (
        !input ||
        typeof requestId !== "string" ||
        !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId) ||
        activeGoalChats.has(requestId) ||
        (input.mode === "weekly-minimum"
          ? !/^\d{4}-\d{2}-\d{2}$/.test(input.weekStart) ||
            !/^\d{4}-\d{2}-\d{2}$/.test(input.weekEnd) ||
            typeof input.draft !== "string" ||
            !Array.isArray(input.focusProjects) ||
            !Array.isArray(input.commitments)
          : typeof input.quarter !== "string" || !/^\d{4}-Q[1-4]$/.test(input.quarter)) ||
        typeof input.section !== "string" ||
        !input.section.trim() ||
        !Array.isArray(input.messages) ||
        input.messages.at(-1)?.role !== "user" ||
        input.messages.some(
          (m) => !m || (m.role !== "user" && m.role !== "assistant") || typeof m.text !== "string",
        )
      ) {
        throw new Error("Invalid goal chat request.");
      }
      const content = JSON.stringify(input);
      if (Buffer.byteLength(content, "utf8") > 60_000)
        throw new Error("This goal conversation is too large.");
      if (!model) throw new Error("Choose an available model in Settings.");
      const job: { cancelled: boolean; runtime?: DurableAgentWorker } = { cancelled: false };
      activeGoalChats.set(requestId, job);
      try {
        const runtime = getWorker();
        const ref = await runtime.registerModel(model, true);
        if (job.cancelled) return null;
        job.runtime = runtime;
        const raw = await runtime.request<string | null>("goal-chat", {
          model: ref,
          requestId,
          content,
          workflow: input.mode === "weekly-minimum" ? "weekly-minimum-chat" : "quarterly-goal-chat",
        });
        if (job.cancelled || raw === null) return null;
        try {
          const answer = JSON.parse(raw.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ""));
          if (typeof answer.reply === "string" && answer.reply.trim()) {
            if (input.mode === "weekly-minimum" && input.alignment) {
              const targets = new Set([
                "minimum",
                ...(Array.isArray(input.alignment.targets)
                  ? input.alignment.targets.flatMap((target) =>
                      target && typeof target.id === "string" ? [target.id] : [],
                    )
                  : []),
              ]);
              const seenAdjustments = new Set<string>();
              const adjustments = (Array.isArray(answer.adjustments) ? answer.adjustments : [])
                .filter(
                  (item): item is WeeklyPlanAdjustment =>
                    item &&
                    typeof item.target === "string" &&
                    targets.has(item.target) &&
                    typeof item.text === "string" &&
                    Boolean(item.text.trim()) &&
                    item.text.length <= 1000,
                )
                .map(({ target, text }) => ({ target, text: text.trim() }))
                .filter(({ target, text }) => {
                  const key = JSON.stringify([target, text]);
                  if (seenAdjustments.has(key)) return false;
                  seenAdjustments.add(key);
                  return true;
                })
                .slice(0, 2);
              return { reply: answer.reply, ...(adjustments.length ? { adjustments } : {}) };
            }
            return {
              reply: answer.reply,
              ...(typeof answer.goal === "string" && answer.goal.trim()
                ? { goal: answer.goal }
                : {}),
              ...(input.mode !== "weekly-minimum" &&
              typeof answer.signOfProgress === "string" &&
              answer.signOfProgress.trim()
                ? { signOfProgress: answer.signOfProgress }
                : {}),
            };
          }
        } catch {
          // A plain Markdown reply remains useful but never becomes an insertable proposal.
        }
        return { reply: raw };
      } finally {
        activeGoalChats.delete(requestId);
      }
    },
  );

  const activeWeekReviews = new Map<string, Promise<WeekReviewReport>>();
  ipcMain.handle(
    "todu:planning:generate-week-review",
    async (_event, period: string, requestedCategories: unknown) => {
      const categories = parseLifeCategories(requestedCategories);
      const sunday =
        typeof period === "string" && /^\d{4}-\d{2}-\d{2}$/.test(period)
          ? new Date(`${period}T00:00:00Z`)
          : null;
      if (
        !categories ||
        !sunday ||
        sunday.getUTCDay() !== 0 ||
        sunday.toISOString().slice(0, 10) !== period
      )
        throw new Error("Invalid weekly review request.");
      const running = activeWeekReviews.get(period);
      if (running) return running;
      const selected = model;
      if (!selected) throw new Error("Choose an available model in Settings.");
      const run = async (): Promise<WeekReviewReport> => {
        // Connect to the quarter containing the reviewed Sunday, not the new planning week.
        const quarterKey = `${sunday.getUTCFullYear()}-Q${Math.floor(sunday.getUTCMonth() / 3) + 1}`;
        const saved = await todu.planning.getWeekReview(period);
        if (!saved.ok) throw new Error("Could not load the saved weekly review.");
        if (saved.value) return saved.value;
        const [plan, quarter, evidence] = await Promise.all([
          todu.planning.getWeekPlan(period),
          todu.planning.getQuarter(quarterKey),
          todu.planning.getWeekEvidence(period, loadSettings().timezone),
        ]);
        if (!plan.ok) throw new Error("Could not load the weekly plan.");
        if (!quarter.ok) throw new Error("Could not load the quarterly plan.");
        if (!evidence.ok) throw new Error("Could not load last week’s activity.");
        let previewMarkdown: string | undefined;
        if (!plan.value && !app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
          try {
            const preview = JSON.parse(
              await readFile(
                join(loadElectronConfig().storagePath, "weekly-review-preview.json"),
                "utf8",
              ),
            );
            if (preview.weekStart === period && typeof preview.markdown === "string")
              previewMarkdown = preview.markdown;
          } catch {
            /* This week can be reviewed without a saved plan. */
          }
        }
        const facts = evidence.value;
        const projectTasks = [
          ...facts.completedTasks,
          ...facts.canceledTasks,
          ...facts.scheduledTasks,
        ];
        const focus = [...(plan.value?.focusProjects ?? [])];
        if (!plan.value && previewMarkdown) {
          const section =
            /^## Focus[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(previewMarkdown)?.[1] ?? "";
          const slug = (name: string) =>
            name
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-")
              .replace(/^-|-$/g, "");
          const tokens = new Set(
            [...section.matchAll(/`([^`]+)`/g)].map((match) => slug(match[1])),
          );
          const available = await todu.project.list();
          if (available.ok) {
            for (const project of available.value) {
              if (tokens.has(slug(project.name)))
                focus.push({ id: project.id, name: project.name });
            }
          }
        }
        const projects = focus.map((project) => {
          const taskIds = [
            ...new Set<string>(
              projectTasks
                .filter((task) => task.projectId === project.id)
                .map((task) => task.source),
            ),
          ];
          return { ...project, taskIds, taskCount: taskIds.length };
        });
        const sourcePlan = plan.value ?? previewMarkdown ?? null;
        const content = JSON.stringify({
          originalPlan: sourcePlan,
          quarterlyPlan: quarter.value,
          categories,
          projects,
          evidence: facts,
        });
        if (Buffer.byteLength(content, "utf8") > Math.min(256_000, selected.contextWindow * 2))
          throw new Error(
            "This week has more evidence than the selected model can review in one request.",
          );
        const runtime = getWorker();
        const ref = await runtime.registerModel(selected, true);
        const { markdown } = await runtime.request<{ markdown: string }>("weekly-review", {
          model: ref,
          requestId: randomUUID(),
          content,
        });
        const raw = JSON.parse(markdown.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ""));
        if (typeof raw.overview !== "string" || !raw.overview.trim())
          throw new Error("The model did not return a usable weekly review.");
        const categoryRows: { id: string; rating?: unknown; summary?: unknown }[] = Array.isArray(
          raw.categories,
        )
          ? raw.categories.filter((row: unknown) => row && typeof row === "object")
          : [];
        const projectRows: { id: string; summary?: unknown }[] = Array.isArray(raw.projects)
          ? raw.projects.filter((row: unknown) => row && typeof row === "object")
          : [];
        const report: WeekReviewReport = {
          overview: raw.overview,
          journal: typeof raw.journal === "string" ? raw.journal : "",
          categories: categories.map(({ id, name }) => {
            const row = categoryRows.find((value) => value.id === id);
            const goalExists = quarter.value?.goals.some((goal) => goal.id === id);
            return {
              id,
              name,
              rating: goalExists
                ? (WEEKLY_RATINGS.find((rating) => rating === row?.rating) ??
                  "Insufficient evidence")
                : "No quarterly goal set",
              summary: typeof row?.summary === "string" ? row.summary : "",
            };
          }),
          projects: projects.map((project) => {
            const summary = projectRows.find((row) => row.id === project.id)?.summary;
            return { ...project, summary: typeof summary === "string" ? summary : "" };
          }),
          modelId: selected.id,
          generatedAt: new Date().toISOString(),
        };
        if (!(await todu.planning.saveWeekReview(period, report)).ok)
          throw new Error("Could not save the weekly review.");
        return report;
      };
      const result = run();
      activeWeekReviews.set(period, result);
      try {
        return await result;
      } finally {
        activeWeekReviews.delete(period);
      }
    },
  );

  const activeReviews = new Map<string, Promise<QuarterReviewAnalysis>>();
  ipcMain.handle("todu:planning:generate-quarter-review", async (_event, period: string) => {
    if (typeof period !== "string" || !/^\d{4}-Q[1-4]$/.test(period))
      throw new Error("Invalid quarter.");
    const existing = activeReviews.get(period);
    if (existing) return existing;
    const selected = model;
    if (!selected) throw new Error("Choose an available model in Settings.");
    const run = async (): Promise<QuarterReviewAnalysis> => {
      const [plan, review, evidence] = await Promise.all([
        todu.planning.getQuarter(period),
        todu.planning.getQuarterReview(period),
        todu.planning.getQuarterEvidence(period, loadSettings().timezone),
      ]);
      if (!plan.ok || !review.ok || !evidence.ok)
        throw new Error("Could not load the quarter’s records.");
      if (!review.value)
        throw new Error("Save the quarter’s reflections before generating a review.");
      const { analysis: _previous, ...reflections } = review.value;
      const content = JSON.stringify({ originalPlan: plan.value, reflections, ...evidence.value });
      // Fail clearly rather than silently dropping evidence from large quarters.
      if (Buffer.byteLength(content, "utf8") > Math.min(256_000, selected.contextWindow * 2)) {
        throw new Error("The quarter has more evidence than this review can send in one request.");
      }
      const runtime = getWorker();
      const ref = await runtime.registerModel(selected, true);
      const generated = await runtime.request<
        Pick<QuarterReviewAnalysis, "markdown" | "promptVersion">
      >("review", { model: ref, requestId: randomUUID(), content });
      const analysis = {
        ...generated,
        modelId: selected.id,
        generatedAt: new Date().toISOString(),
      };
      const current = await todu.planning.getQuarterReview(period);
      if (
        !current.ok ||
        !current.value ||
        JSON.stringify(current.value) !== JSON.stringify(review.value)
      ) {
        throw new Error("The reflections changed while the review was running. Generate it again.");
      }
      if (!(await todu.planning.saveQuarterReview(period, { ...reflections, analysis })).ok) {
        throw new Error("Could not save the generated review.");
      }
      return analysis;
    };
    const result = run();
    activeReviews.set(period, result);
    try {
      return await result;
    } finally {
      activeReviews.delete(period);
    }
  });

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

  ipcMain.removeHandler("todu:planning:generate-week-review");
  ipcMain.removeHandler("todu:planning:generate-quarter-review");
  ipcMain.removeHandler("todu:planning:goal-chat");
  ipcMain.removeHandler("todu:planning:abort-goal-chat");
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
