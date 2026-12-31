import { type ChildProcess, fork } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fauxAssistantMessage, fauxProvider, fauxToolCall } from "@earendil-works/pi-ai";
import type { Todu } from "@todu/engine";
import type { BrowserWindow } from "electron";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupAgent, teardownAgent } from "./agent.js";
import { models } from "./models.js";

const desktop = vi.hoisted(() => ({
  userData: "",
  encrypted: true,
  children: new Set<ChildProcess>(),
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
}));
vi.mock("electron", () => ({
  app: { getPath: () => desktop.userData, isPackaged: false },
  utilityProcess: {
    fork: (file: string, args: string[]) => {
      const child = fork(file, args, { serialization: "advanced" });
      desktop.children.add(child);
      child.once("exit", () => desktop.children.delete(child));
      return Object.assign(child, { postMessage: child.send.bind(child) });
    },
  },
  ipcMain: {
    handle: (channel: string, callback: (...args: unknown[]) => unknown) =>
      desktop.handlers.set(channel, callback),
    removeHandler: (channel: string) => desktop.handlers.delete(channel),
  },
  safeStorage: {
    isEncryptionAvailable: () => desktop.encrypted,
    encryptString: (value: string) => Buffer.from(`encrypted:${value}`),
    decryptString: (value: Buffer) => value.toString().slice("encrypted:".length),
  },
}));

vi.mock("./config.js", () => ({
  loadElectronConfig: () => ({ storagePath: desktop.userData }),
}));

beforeEach(() => {
  desktop.userData = fs.mkdtempSync(path.join(os.tmpdir(), "todu-pi-"));
  desktop.encrypted = true;
});
afterEach(async () => {
  const closed = Array.from(desktop.children, (child) => once(child, "exit"));
  teardownAgent();
  await Promise.all(closed);
  fs.rmSync(desktop.userData, { recursive: true, force: true });
});

describe("Pi Durable worker integration", () => {
  it("lets Stop cancel a streaming turn over the worker boundary", async () => {
    const faux = fauxProvider({ provider: "desktop-worker-stop-test" });
    const model = faux.getModel();
    models.setProvider(faux.provider);
    fs.writeFileSync(
      path.join(desktop.userData, "agent-settings.json"),
      JSON.stringify({ provider: model.provider, modelId: model.id, timezone: "America/Chicago" }),
    );
    let providerStarted = false;
    let providerAborted = false;
    faux.setResponses([
      (_context, options) => {
        providerStarted = true;
        return new Promise((_, reject) => {
          options.signal?.addEventListener(
            "abort",
            () => {
              providerAborted = true;
              reject(new Error("Cancelled"));
            },
            { once: true },
          );
        });
      },
    ]);
    const send = vi.fn();
    const window = { isDestroyed: () => false, webContents: { send } } as unknown as BrowserWindow;
    setupAgent({} as Todu, window);
    const reply = desktop.handlers.get("todu:agent:send")?.(null, "Start a response");
    await vi.waitFor(() => expect(providerStarted).toBe(true));
    await desktop.handlers.get("todu:agent:abort")?.(null);
    await reply;
    await vi.waitFor(() => expect(providerAborted).toBe(true));
    expect(send).toHaveBeenLastCalledWith("todu:agent:event", { type: "agent_end" });
  });

  it("generates and saves a quiet quarter review through the same Pi Durable worker", async () => {
    const faux = fauxProvider({ provider: "desktop-review-test", tokensPerSecond: Infinity });
    const model = faux.getModel();
    models.setProvider(faux.provider);
    fs.writeFileSync(
      path.join(desktop.userData, "agent-settings.json"),
      JSON.stringify({
        provider: model.provider,
        modelId: model.id,
        timezone: "America/Chicago",
      }),
    );
    const reflections = { impression: "The demo site shipped", sections: [] };
    const save = vi.fn().mockResolvedValue({ ok: true, value: null });
    const getEvidence = vi
      .fn()
      .mockResolvedValue({ ok: true, value: { completedTasks: [{ title: "Demo site" }] } });
    const send = vi.fn();
    const window = { isDestroyed: () => false, webContents: { send } } as unknown as BrowserWindow;
    setupAgent(
      {
        planning: {
          getQuarter: vi.fn().mockResolvedValue({ ok: true, value: null }),
          getQuarterReview: vi.fn().mockResolvedValue({ ok: true, value: reflections }),
          getQuarterEvidence: getEvidence,
          saveQuarterReview: save,
        },
      } as unknown as Todu,
      window,
    );
    faux.setResponses([fauxAssistantMessage("The demo site shipped after testing.")]);
    const review = await desktop.handlers.get("todu:planning:generate-quarter-review")?.(
      null,
      "2026-Q4",
    );
    expect(review).toMatchObject({
      markdown: "The demo site shipped after testing.",
      promptVersion: "quarterly-review-v7",
      modelId: model.id,
    });
    expect(getEvidence).toHaveBeenCalledWith("2026-Q4", "America/Chicago");
    expect(save).toHaveBeenCalledWith("2026-Q4", { ...reflections, analysis: review });
    expect(send).not.toHaveBeenCalled();
    expect(desktop.children.size).toBe(1);
    faux.setResponses([fauxAssistantMessage("Now this is chat.")]);
    await desktop.handlers.get("todu:agent:send")?.(null, "Say hello");
    expect(desktop.children.size).toBe(1);
    expect(send).toHaveBeenCalled();
  });

  it.each([true, false])("saves a first weekly review once (has plans: %s)", async (hasPlans) => {
    const faux = fauxProvider({ provider: "desktop-week-review", tokensPerSecond: Infinity });
    const model = faux.getModel();
    models.setProvider(faux.provider);
    fs.writeFileSync(
      path.join(desktop.userData, "agent-settings.json"),
      JSON.stringify({
        provider: model.provider,
        modelId: model.id,
        timezone: "America/Chicago",
      }),
    );
    const ok = (value: unknown) => ({ ok: true, value });
    let saved: unknown = null;
    const save = vi.fn(async (_period, value) => {
      saved = value;
      return ok(null);
    });
    const getWeekEvidence = vi.fn(async () =>
      ok({
        bounds: { last: "2026-12-19" },
        completedTasks: [],
        canceledTasks: [],
        scheduledTasks: [],
        journal: [],
        habits: [],
        newProjects: [],
        taskComments: [{ taskId: "demo", content: "Recorded a demo." }],
      }),
    );
    setupAgent(
      {
        task: {
          list: async () =>
            ok([{ id: "demo", title: "Demo", projectId: "sound", status: "active", labels: [] }]),
          get: async () => ok({ description: "A demo for rehearsal." }),
        },
        project: { list: async () => ok([{ id: "sound", name: "Sound" }]) },
        habit: { list: async () => ok([]) },
        planning: {
          getWeekReview: async () => ok(saved),
          getWeekPlan: async () =>
            ok(hasPlans ? { minimum: "Record a song", focusProjects: [], taskIds: [] } : null),
          getQuarter: async () =>
            ok(
              hasPlans
                ? {
                    goals: [
                      {
                        id: "music",
                        name: "Music",
                        outcome: "Record a song",
                        success: "One rough take",
                      },
                    ],
                    focusProjects: [],
                  }
                : null,
            ),
          getWeekEvidence,
          saveWeekReview: save,
        },
      } as unknown as Todu,
      { isDestroyed: () => false, webContents: { send: vi.fn() } } as unknown as BrowserWindow,
    );
    const response = {
      overview: "Time to practice.",
      journal: "A quiet week.",
      categories: [
        { id: "music", rating: "On track", summary: "A rough take." },
        { id: "family", summary: "Dinner together." },
      ],
      projects: [{ id: "sound", summary: "Recorded a demo." }],
      focusAlignment: hasPlans ? "Met the minimum." : null,
      lookingAhead: "Listen to the take.",
    };
    faux.setResponses([
      fauxAssistantMessage(JSON.stringify(response)),
      fauxAssistantMessage(JSON.stringify({ ...response, categories: [] })),
      fauxAssistantMessage(JSON.stringify({ ...response, overview: "New perspective." })),
    ]);
    const generate = desktop.handlers.get("todu:planning:generate-week-review");
    const categories = [
      { id: "music", name: "Music" },
      { id: "family", name: "Family" },
    ];
    const result = await generate?.(null, "2026-12-13", categories);
    expect(result).toMatchObject({
      projects: [{ id: "sound", name: "Sound", taskIds: ["demo"], taskCount: 1 }],
      lookingAhead: "Listen to the take.",
      categories: [
        { id: "music", rating: hasPlans ? "On track" : "No quarterly goal set" },
        { id: "family", rating: "No quarterly goal set" },
      ],
    });
    expect(await generate?.(null, "2026-12-13", categories)).toEqual(result);
    expect(getWeekEvidence).toHaveBeenCalledOnce();
    expect(save).toHaveBeenCalledOnce();
    if (hasPlans) expect(result).toHaveProperty("focusAlignment", "Met the minimum.");
    else expect(result).not.toHaveProperty("focusAlignment");
    await expect(generate?.(null, "2026-12-13", categories, true)).rejects.toThrow("sections");
    expect(save).toHaveBeenCalledOnce();
    expect(await generate?.(null, "2026-12-13", categories)).toEqual(result);
    const refreshed = await generate?.(null, "2026-12-13", categories, true);
    expect(refreshed).toHaveProperty("overview", "New perspective.");
    expect(await generate?.(null, "2026-12-13", categories)).toEqual(refreshed);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("answers goal chat through Durable without changing the plan or main chat", async () => {
    const faux = fauxProvider({ provider: "desktop-goal-chat", tokensPerSecond: Infinity });
    const model = faux.getModel();
    models.setProvider(faux.provider);
    fs.writeFileSync(
      path.join(desktop.userData, "agent-settings.json"),
      JSON.stringify({
        provider: model.provider,
        modelId: model.id,
        timezone: "America/Chicago",
      }),
    );
    const send = vi.fn();
    const saveQuarter = vi.fn();
    setupAgent(
      { planning: { saveQuarter } } as unknown as Todu,
      { isDestroyed: () => false, webContents: { send } } as unknown as BrowserWindow,
    );
    faux.setResponses([
      fauxAssistantMessage(
        JSON.stringify({
          reply: "Try making it observable.",
          goal: "Make Contact findable on a phone.",
          signOfProgress: "Three readers find Contact without help.",
        }),
      ),
    ]);
    const reply = await desktop.handlers.get("todu:planning:goal-chat")?.(
      null,
      {
        quarter: "2027-Q1",
        section: "Demo Website Refresh",
        messages: [{ role: "user", text: "How do I measure this?" }],
      },
      randomUUID(),
    );
    expect(reply).toEqual({
      reply: "Try making it observable.",
      goal: "Make Contact findable on a phone.",
      signOfProgress: "Three readers find Contact without help.",
    });
    faux.setResponses([
      fauxAssistantMessage(
        JSON.stringify({
          reply: "Protect the report deadline first.",
          goal: "Send the report by Thursday.",
          signOfProgress: "Not part of a weekly minimum.",
        }),
      ),
    ]);
    const categoryIntents = Array.from({ length: 24 }, (_, i) => ({
      name: `Category ${i}`,
      intent: "練".repeat(1000),
    }));
    expect(Buffer.byteLength(JSON.stringify(categoryIntents))).toBeGreaterThan(60_000);
    const weekly = await desktop.handlers.get("todu:planning:goal-chat")?.(
      null,
      {
        mode: "weekly-minimum",
        weekStart: "2026-12-20",
        weekEnd: "2026-12-26",
        section: "Minimum Successful Week",
        draft: "",
        focusProjects: ["Demo Website Refresh"],
        categoryIntents,
        commitments: [{ title: "Send report", dueDate: "2026-12-24" }],
        messages: [{ role: "user", text: "Suggest a realistic minimum" }],
      },
      randomUUID(),
    );
    expect(weekly).toEqual({
      reply: "Protect the report deadline first.",
      goal: "Send the report by Thursday.",
    });
    faux.setResponses([
      fauxAssistantMessage(
        JSON.stringify({
          reply: "The demo supports the quarter’s goal.",
          adjustments: [
            { target: "demo", text: "Ask three people to find Contact." },
            { target: "unknown", text: "Do not attach this to the wrong project." },
          ],
        }),
      ),
    ]);
    const check = await desktop.handlers.get("todu:planning:goal-chat")?.(
      null,
      {
        mode: "weekly-minimum",
        weekStart: "2026-12-20",
        weekEnd: "2026-12-26",
        section: "Quarterly goal check",
        draft: "",
        focusProjects: ["Demo"],
        categoryIntents,
        commitments: [],
        alignment: { quarter: "2026-Q4", goals: [], targets: [{ id: "demo", name: "Demo" }] },
        messages: [{ role: "user", text: "Check alignment" }],
      },
      randomUUID(),
    );
    expect(categoryIntents[0].intent).toHaveLength(1000);
    expect(check).toEqual({
      reply: "The demo supports the quarter’s goal.",
      adjustments: [{ target: "demo", text: "Ask three people to find Contact." }],
    });
    expect(saveQuarter).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("stops an active planning reply without cancelling the main chat", async () => {
    const faux = fauxProvider({ provider: "desktop-goal-stop", tokensPerSecond: 60 });
    const model = faux.getModel();
    models.setProvider(faux.provider);
    fs.writeFileSync(
      path.join(desktop.userData, "agent-settings.json"),
      JSON.stringify({ provider: model.provider, modelId: model.id, timezone: "America/Chicago" }),
    );
    const emit = vi.fn();
    setupAgent(
      {} as Todu,
      { isDestroyed: () => false, webContents: { send: emit } } as unknown as BrowserWindow,
    );
    faux.setResponses([
      fauxAssistantMessage("A long planning response. ".repeat(300)),
      fauxAssistantMessage("Regular chat still works."),
    ]);
    const id = randomUUID();
    const reply = desktop.handlers.get("todu:planning:goal-chat")?.(
      null,
      {
        quarter: "2027-Q1",
        section: "Music",
        messages: [{ role: "user", text: "Suggest a goal" }],
      },
      id,
    );
    await vi.waitFor(() => expect(faux.state.callCount).toBe(1), { timeout: 2500 });
    await desktop.handlers.get("todu:planning:abort-goal-chat")?.(null, id);
    await expect(reply).resolves.toBeNull();
    expect(emit).not.toHaveBeenCalled();
    await desktop.handlers.get("todu:agent:send")?.(null, "Say hello");
    expect(emit).toHaveBeenCalledWith(
      "todu:agent:event",
      expect.objectContaining({ type: "message_end" }),
    );
  });

  it("keeps the desktop chat IPC and daemon tool calls working through the durable worker", async () => {
    const faux = fauxProvider({ provider: "desktop-worker-test", tokensPerSecond: Infinity });
    const model = faux.getModel();
    models.setProvider(faux.provider);
    fs.writeFileSync(
      path.join(desktop.userData, "agent-settings.json"),
      JSON.stringify({ provider: model.provider, modelId: model.id, timezone: "America/Chicago" }),
    );
    const list = vi.fn(async () => ({ ok: true as const, value: [] }));
    const send = vi.fn();
    const window = { isDestroyed: () => false, webContents: { send } } as unknown as BrowserWindow;
    setupAgent({ task: { list } } as unknown as Todu, window);
    faux.setResponses([
      fauxAssistantMessage(fauxToolCall("list_tasks", { status: ["inprogress"] }), {
        stopReason: "toolUse",
      }),
      fauxAssistantMessage("No matching tasks"),
      fauxAssistantMessage("Clean conversation"),
    ]);
    await desktop.handlers.get("todu:agent:send")?.(null, "Show inprogress tasks");
    expect(list).toHaveBeenCalledWith({ status: ["inprogress"] }, undefined);
    const events = () =>
      send.mock.calls
        .filter(([channel]) => channel === "todu:agent:event")
        .map(([, event]) => event);
    expect(events().map((event) => event.type)).toEqual(
      expect.arrayContaining([
        "agent_start",
        "message_update",
        "tool_execution_start",
        "tool_execution_end",
        "agent_end",
      ]),
    );
    expect(events()).toContainEqual(
      expect.objectContaining({
        type: "message_end",
        message: expect.objectContaining({
          content: expect.arrayContaining([expect.objectContaining({ text: "No matching tasks" })]),
        }),
      }),
    );
    await desktop.handlers.get("todu:agent:clear")?.(null);
    expect(events().at(-1)).toEqual({ type: "messages_cleared" });
    await desktop.handlers.get("todu:agent:send")?.(null, "Start again");
    expect(events()).toContainEqual(
      expect.objectContaining({
        type: "message_end",
        message: expect.objectContaining({
          content: expect.arrayContaining([
            expect.objectContaining({ text: "Clean conversation" }),
          ]),
        }),
      }),
    );
  });
});
