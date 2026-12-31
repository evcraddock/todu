import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";
import { createModels } from "@earendil-works/pi-ai/models";
import { createRegistry, defineExtension, defineTool } from "@earendil-works/pi-durable";
import { serveAssistant } from "./channel.mjs";
import { loadQuarterlyReviewPrompt } from "./quarterly-review-prompt.mjs";
import { openAssistantService } from "./service.mjs";

// Electron utilityProcess supplies a private parent port. Node's fork supplies the
// equivalent authenticated-by-parent pipe for development and compatibility tests.
const port = process.parentPort;
const send = port ? (message) => port.postMessage(message) : (message) => process.send?.(message);
const listen = (listener) => {
  const dispatch = port ? (event) => listener(event.data) : listener;
  const source = port ?? process;
  source.on("message", dispatch);
  return () => source.off("message", dispatch);
};
const pending = new Map();
const modelKey = (provider, id) => JSON.stringify([provider, id]);
const catalog = new Map();

function hostCall(method, params, signal, onEvent) {
  const id = randomUUID();
  return new Promise((resolve, reject) => {
    const abort = () => send({ type: "host-cancel", id });
    if (signal?.aborted) {
      reject(new Error("Cancelled"));
      return;
    }
    signal?.addEventListener("abort", abort, { once: true });
    pending.set(id, {
      onEvent,
      finish(message) {
        signal?.removeEventListener("abort", abort);
        if (message.error) reject(new Error(message.error));
        else resolve(message.result);
      },
    });
    send({ type: "host-request", id, method, params });
  });
}

function stream(model, input, options = {}) {
  const events = createAssistantMessageEventStream();
  const { signal } = options;
  // Keep callbacks, telemetry objects and credentials on the owning side.
  // Chat remains a live stream rather than asking providers to defer it.
  const keys = [
    "reasoning", "sessionId", "thinkingBudgets", "toolChoice", "maxTokens",
    "temperature", "cacheRetention", "transport", "timeoutMs", "disableContinuation",
  ];
  const streamOptions = Object.fromEntries(
    keys.filter((key) => options[key] !== undefined).map((key) => [key, options[key]]),
  );
  void hostCall(
    "stream",
    { model: { provider: model.provider, modelId: model.id }, input, options: streamOptions },
    signal,
    (event) => events.push(event),
  ).then(
    (result) => events.end(result),
    (error) =>
      events.end({
        role: "assistant",
        content: [],
        api: model.api,
        provider: model.provider,
        model: model.id,
        usage: {
          input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: signal?.aborted ? "aborted" : "error",
        errorMessage: error.message,
        timestamp: Date.now(),
      }),
  );
  return events;
}

const models = Object.assign(createModels(), {
  getModel: (provider, id) => catalog.get(modelKey(provider, id)),
  streamSimple: stream,
  completeSimple: (model, input, options) => stream(model, input, options).result(),
});

let service;
const channel = { listen, send };
listen((message) => {
  if (message?.type === "host-event") {
    pending.get(message.id)?.onEvent?.(message.event);
  } else if (message?.type === "host-response") {
    const request = pending.get(message.id);
    pending.delete(message.id);
    request?.finish(message);
  } else if (message?.type === "model" && message.model) {
    catalog.set(modelKey(message.model.provider, message.model.id), message.model);
  } else if (message?.type === "init" && !service) {
    const registry = createRegistry();
    const tools = message.tools.map(({ name, description, parameters }) =>
      defineTool({
        name, description, parameters, replay: "unsafe", executionMode: "sequential",
        async execute(args, api, context) {
          const result = await hostCall("tool", {
            name, args, callId: api.callId, conversationId: api.conversationId,
          }, context.signal);
          if (result.details?.isError) {
            throw new Error(result.content?.find((part) => part.type === "text")?.text || "Todu tool failed.");
          }
          return { output: result.content, details: result.details };
        },
      }));
    const chat = defineExtension({ name: "todu-chat", tools });
    registry.install(chat);
    service = Promise.all([
      loadQuarterlyReviewPrompt(),
      readFile(new URL("./prompts/quarterly-goal-chat.md", import.meta.url), "utf8"),
      readFile(new URL("./prompts/weekly-review-v2.md", import.meta.url), "utf8"),
      readFile(new URL("./prompts/weekly-minimum-chat.md", import.meta.url), "utf8"),
      readFile(new URL("./prompts/quarterly-evidence-v1.md", import.meta.url), "utf8"),
    ]).then(([review, goalChat, weeklyReview, weeklyMinimumChat, evidence]) =>
      openAssistantService({
        directory: message.directory,
        models,
        registry,
        workflows: new Map([
          ["chat", { extensions: [chat] }],
          ["quarterly-review", review],
          ["quarterly-evidence", { instructions: evidence, version: "quarterly-evidence-v1" }],
          ["weekly-review", { instructions: weeklyReview, version: "weekly-review-v2" }],
          ["quarterly-goal-chat", { instructions: goalChat }],
          ["weekly-minimum-chat", { instructions: weeklyMinimumChat }],
        ]),
      }),
    );
    void service.then(
      (opened) => {
        const close = serveAssistant(channel, opened);
        process.once("disconnect", () => void close());
        send({ type: "ready" });
      },
      (error) => send({ type: "startup-error", error: error.message }),
    );
  }
});
