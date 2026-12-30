import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("a separate process runs the durable service across a private channel", { timeout: 5000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "todu-durable-child-"));
  const worker = fork(fileURLToPath(new URL("./fixtures/faux-child.mjs", import.meta.url)), [dir]);
  const exit = once(worker, "exit");
  let seq = 0;
  async function request(method, params) {
    const id = String(++seq);
    worker.send({ type: "request", id, method, params });
    const [reply] = await Promise.race([
      once(worker, "message"),
      exit.then(() => { throw new Error("Worker stopped before replying."); }),
    ]);
    assert.equal(reply.id, id);
    assert.equal(reply.error, undefined);
    return reply.result;
  }
  try {
    assert.notEqual(worker.pid, process.pid);
    const id = await request("create", { model: { provider: "worker-test", modelId: "mock" } });
    const result = await request("send", { id, content: "test", requestId: "synthetic" });
    assert.equal(result.status, "done");
    await request("close", {});
  } finally {
    if (worker.connected) worker.disconnect();
    await exit;
    await rm(dir, { force: true, recursive: true });
  }
});

test("production worker supports chat tools and distinct quarterly evidence and review workflows", { timeout: 8000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "todu-production-worker-"));
  const worker = fork(fileURLToPath(new URL("./worker.mjs", import.meta.url)), [dir]);
  const exit = once(worker, "exit");
  const { createModels } = await import("@earendil-works/pi-ai/models");
  const { fauxAssistantMessage, fauxProvider, fauxToolCall } =
    await import("@earendil-works/pi-ai/providers/faux");
  const fake = fauxProvider({ provider: "worker-test", models: [{ id: "mock" }] });
  const models = createModels();
  models.setProvider(fake.provider);
  fake.setResponses([
    fauxAssistantMessage(fauxToolCall("list_tasks", { status: "active" }), { stopReason: "toolUse" }),
    fauxAssistantMessage("Here is the task list."),
    fauxAssistantMessage("Evidence digest"),
    fauxAssistantMessage("Final report"),
  ]);
  let calls = 0;
  const streamed = [];
  const nextMessage = async (predicate) => {
    return new Promise((resolve, reject) => {
      const listen = (message) => {
        if (predicate(message)) {
          worker.off("message", listen);
          worker.off("exit", stopped);
          resolve(message);
        }
      };
      const stopped = () => {
        worker.off("message", listen);
        reject(new Error("Worker exited."));
      };
      worker.on("message", listen);
      worker.once("exit", stopped);
    });
  };
  worker.on("message", (message) => {
    if (message.type !== "host-request") return;
    void (async () => {
      try {
        let result;
        if (message.method === "stream") {
          const stream = models.streamSimple(fake.getModel(), message.params.input, message.params.options);
          for await (const event of stream) {
            streamed.push(event);
            worker.send({ type: "host-event", id: message.id, event });
          }
          result = await stream.result();
        } else {
          assert.equal(message.method, "tool");
          assert.equal(message.params.name, "list_tasks");
          assert.deepEqual(message.params.args, { status: "active" });
          calls++;
          result = { content: [{ type: "text", text: "Demo task" }], details: {} };
        }
        worker.send({ type: "host-response", id: message.id, result });
      } catch (error) {
        worker.send({ type: "host-response", id: message.id, error: error.message });
      }
    })();
  });
  try {
    const ready = nextMessage((message) => ["ready", "startup-error"].includes(message.type));
    worker.send({
      type: "init", directory: dir,
      tools: [{
        name: "list_tasks", description: "List tasks",
        parameters: { type: "object", properties: { status: { type: "string" } }, required: ["status"] },
      }],
    });
    const startup = await ready;
    assert.equal(startup.type, "ready", startup.error);
    worker.send({ type: "model", model: fake.getModel() });
    async function request(method, params) {
      const id = method;
      const response = nextMessage((message) => message.type === "response" && message.id === id);
      worker.send({ type: "request", id, method, params });
      const reply = await response;
      assert.equal(reply.error, undefined);
      return reply.result;
    }
    const id = await request("create", { workflow: "chat", model: { provider: "worker-test", modelId: "mock" } });
    const turn = await request("send", { id, content: "Show tasks", requestId: "production-worker" });
    assert.equal(turn.status, "done", JSON.stringify({turn, calls, streamed: streamed.map(e=>e.type)}));
    assert.equal(calls, 1);
    assert.ok(streamed.some((event) => event.type === "text_delta"));
    assert.ok(streamed.some((event) => event.type === "done" &&
      event.message.content.some((part) => part.type === "text" && part.text === "Here is the task list.")));
    const model = { provider: "worker-test", modelId: "mock" };
    const digest = await request("quarterly-evidence", { model, requestId: "batch", content: "Records" });
    assert.deepEqual(digest, { markdown: "Evidence digest", promptVersion: "quarterly-evidence-v1" });
    const review = await request("review", { model, requestId: "final", content: digest.markdown });
    assert.equal(review.markdown, "Final report");
    assert.match(review.promptVersion, /^quarterly-review-v/);
    await request("close", {});
  } finally {
    if (worker.connected) worker.disconnect();
    await exit;
    await rm(dir, { force: true, recursive: true });
  }
});
