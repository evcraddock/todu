import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/chord/context";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider } from "@earendil-works/pi-ai/providers/faux";
import { openRuntime } from "./runtime.mjs";

test("one durable runtime isolates two conversations and reopens without replaying a submitted turn", async () => {
  const directory = await mkdtemp(join(tmpdir(), "todu-assistant-worker-"));
  const faux = fauxProvider({ provider: "todu-test", models: [{ id: "mock-model" }] });
  const models = createModels();
  models.setProvider(faux.provider);
  faux.setResponses([fauxAssistantMessage("chat answer"), fauxAssistantMessage("workflow answer")]);
  const model = { provider: "todu-test", modelId: "mock-model" };
  let runtime;
  try {
    runtime = await openRuntime({ directory, models });
    const chat = await runtime.createConversation({ model, instructions: "Todu chat" });
    const workflow = await runtime.createConversation({ model, instructions: "Todu review test" });
    assert.notEqual(chat.id, workflow.id);
    const input = { type: "input", content: "chat prompt", requestId: "chat-request" };
    const a = await chat.submit(input, context);
    const b = await workflow.submit(
      { type: "input", content: "workflow prompt", requestId: "workflow-request" },
      context,
    );
    assert.equal((await a.wait(context)).status, "done");
    assert.equal((await b.wait(context)).status, "done");
    await runtime.close();
    runtime = undefined;
    runtime = await openRuntime({ directory, models });
    const restored = await runtime.harness.conversation(chat.id, context);
    assert.ok(restored);
    const replay = await restored.submit(input, context);
    assert.equal(replay.id, a.id);
    assert.equal((await replay.wait(context)).status, "done");
    assert.equal(faux.state.callCount, 2);
    const entries = JSON.stringify(await restored.entries({ order: "descending" }, 25, undefined, context));
    assert.match(entries, /chat prompt/);
    assert.doesNotMatch(entries, /workflow prompt/);
  } finally {
    try { await runtime?.close(); } finally { await rm(directory, { recursive: true, force: true }); }
  }
});
