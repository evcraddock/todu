import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type { AgentTool } from "@earendil-works/pi-agent-core";
import type { Api, Context, Model, SimpleStreamOptions } from "@earendil-works/pi-ai";
import { app, utilityProcess } from "electron";
import type { TSchema } from "typebox";
import { loadElectronConfig } from "./config.js";
import { models } from "./models.js";

type Pending = { resolve(value: unknown): void; reject(error: Error): void };

export class DurableAgentWorker {
  private readonly child;
  private readonly pending = new Map<string, Pending>();
  private readonly hostCalls = new Map<string, AbortController>();
  private readonly allowedModels = new Map<string, { model: Model<Api>; outputLimit?: number }>();
  private readonly quietModels = new Set<string>();
  private readonly ready: Promise<void>;
  private failed: Error | null = null;

  constructor(
    private readonly tools: AgentTool<TSchema>[],
    private readonly emit: (event: object) => void,
  ) {
    const root = app.isPackaged
      ? join(process.resourcesPath, "assistant-worker")
      : join(__dirname, "../../assistant-worker");
    const store = join(loadElectronConfig().storagePath, "assistant");
    this.child = utilityProcess.fork(join(root, "worker.mjs"), [], {
      serviceName: "Todu Assistant",
    });
    this.ready = new Promise((resolve, reject) => {
      const startupTimeout = setTimeout(() => {
        this.fail(new Error("Todu’s assistant worker did not start."));
        this.child.kill();
      }, 10_000);
      this.child.on("message", (message) => {
        if (message.type === "ready") {
          clearTimeout(startupTimeout);
          resolve();
        } else if (message.type === "startup-error") {
          this.fail(new Error("Todu’s assistant worker could not start."));
          this.child.kill();
        } else {
          this.receive(message);
        }
      });
      this.child.once("exit", () => {
        clearTimeout(startupTimeout);
        const failure = this.failed ?? new Error("Todu’s assistant worker stopped.");
        this.fail(failure);
        reject(failure);
      });
      this.child.once("spawn", () => {
        this.child.postMessage({
          type: "init",
          directory: store,
          tools: tools.map(({ name, description, parameters }) => ({
            name,
            description,
            parameters: JSON.parse(JSON.stringify(parameters)),
          })),
        });
      });
    });
  }

  get isAvailable(): boolean {
    return !this.failed;
  }

  private fail(error: Error): void {
    if (this.failed) return;
    this.failed = error;
    for (const call of this.hostCalls.values()) call.abort();
    this.hostCalls.clear();
    for (const request of this.pending.values()) request.reject(error);
    this.pending.clear();
  }

  private receive(message: {
    type: string;
    id: string;
    method?: string;
    params?: unknown;
    result?: unknown;
    error?: string;
  }): void {
    if (message.type === "response") {
      const request = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (message.error) request?.reject(new Error(message.error));
      else request?.resolve(message.result);
    } else if (message.type === "host-cancel") {
      this.hostCalls.get(message.id)?.abort();
    } else if (message.type === "host-request") {
      void this.runHostCall(message.id, message.method, message.params);
    }
  }

  private async runHostCall(
    id: string,
    method: string | undefined,
    params: unknown,
  ): Promise<void> {
    const controller = new AbortController();
    this.hostCalls.set(id, controller);
    try {
      let result: unknown;
      if (method === "stream") {
        const { model, input, options } = params as {
          model: { provider: string; modelId: string };
          input: Context;
          options: SimpleStreamOptions;
        };
        const key = JSON.stringify([model.provider, model.modelId]);
        const quiet = this.quietModels.has(key);
        const resolved = this.allowedModels.get(key);
        if (!resolved) throw new Error("The selected model is unavailable.");
        const { model: registered, outputLimit } = resolved;
        const stream = models.streamSimple(registered, input, {
          ...options,
          ...(outputLimit === undefined
            ? {}
            : { maxTokens: Math.min(options.maxTokens ?? outputLimit, outputLimit) }),
          signal: controller.signal,
        });
        for await (const event of stream) {
          this.child.postMessage({ type: "host-event", id, event });
          if (quiet) continue;
          if (event.type === "start") {
            this.emit({ type: "message_start", message: event.partial });
          } else if (event.type === "done" || event.type === "error") {
            this.emit({
              type: "message_end",
              message: event.type === "done" ? event.message : event.error,
            });
          } else if ("partial" in event) {
            this.emit({ type: "message_update", message: event.partial });
          }
        }
        result = await stream.result();
      } else if (method === "tool") {
        const { name, args, callId } = params as { name: string; args: unknown; callId: string };
        const tool = this.tools.find((candidate) => candidate.name === name);
        if (!tool) throw new Error("Unknown Todu tool.");
        this.emit({ type: "tool_execution_start", toolCallId: callId, toolName: name, args });
        try {
          controller.signal.throwIfAborted();
          result = await tool.execute(callId, args, controller.signal);
          const details = (result as { details?: { isError?: boolean } }).details;
          this.emit({
            type: "tool_execution_end",
            toolCallId: callId,
            toolName: name,
            result,
            isError: details?.isError ?? false,
          });
        } catch (error) {
          this.emit({
            type: "tool_execution_end",
            toolCallId: callId,
            toolName: name,
            result: { content: [{ type: "text", text: "Todu tool failed." }] },
            isError: true,
          });
          throw error;
        }
      } else {
        throw new Error("Unknown assistant host operation.");
      }
      if (!this.failed) this.child.postMessage({ type: "host-response", id, result });
    } catch (error) {
      if (!this.failed) {
        this.child.postMessage({
          type: "host-response",
          id,
          error: error instanceof Error ? error.message : "Assistant operation failed.",
        });
      }
    } finally {
      this.hostCalls.delete(id);
    }
  }

  async registerModel(
    model: Model<Api>,
    quiet = false,
    maxOutputTokens?: number,
  ): Promise<{ provider: string; modelId: string }> {
    await this.ready;
    if (this.failed) throw this.failed;
    // Keep capped registrations distinct from concurrent weekly reviews and planning chats.
    const outputLimit =
      maxOutputTokens === undefined ? undefined : Math.min(model.maxTokens, maxOutputTokens);
    const id =
      outputLimit !== undefined
        ? `todu-bounded:${outputLimit}:${model.id}`
        : quiet
          ? `todu-quarter-review:${model.id}`
          : model.id;
    const key = JSON.stringify([model.provider, id]);
    const registered = outputLimit === undefined ? model : { ...model, maxTokens: outputLimit };
    this.allowedModels.set(key, { model: registered, outputLimit });
    if (quiet) this.quietModels.add(key);
    // The worker only needs the public model descriptor. Credentials stay in Electron.
    const { headers: _headers, ...descriptor } = registered;
    this.child.postMessage({ type: "model", model: { ...descriptor, id } });
    return { provider: model.provider, modelId: id };
  }

  async request<T = unknown>(method: string, params: object): Promise<T> {
    await this.ready;
    if (this.failed) throw this.failed;
    const id = randomUUID();
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: (value) => resolve(value as T), reject });
      this.child.postMessage({ type: "request", id, method, params });
    });
  }

  close(): void {
    // The process owns its SQLite handle. Let it close cleanly when possible.
    const timeout = setTimeout(() => this.child.kill(), 2_000);
    timeout.unref();
    void this.request("close", {})
      .catch(() => {})
      .finally(() => {
        clearTimeout(timeout);
        this.child.kill();
      });
  }
}
