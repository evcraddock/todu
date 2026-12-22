import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider } from "@earendil-works/pi-ai/providers/faux";
import { openAssistantService } from "./service.mjs";

test("loads a conversation and supports changes to its prompt and clearing", async () => {
  const directory = await mkdtemp(join(tmpdir(), "todu-assistant-service-"));
  let service;
  try {
    const faux = fauxProvider({ provider: "test", models: [{ id: "mock" }] });
    const models = createModels();
    models.setProvider(faux.provider);
    faux.setResponses([
      fauxAssistantMessage("original reply"),
      fauxAssistantMessage("focused reply"),
      fauxAssistantMessage("after clear"),
      fauxAssistantMessage("background result"),
    ]);
    const workflows = new Map([
      ["chat", { instructions: "General chat" }],
      ["test-background", { instructions: "A separate test workflow" }],
    ]);
    service = await openAssistantService({ directory, models, workflows });
    const request = (method, params) => service.request({ method, params });
    const model = { provider: "test", modelId: "mock" };
    const id = await request("create", { workflow: "chat", model });
    const backgroundId = await request("create", { workflow: "test-background", model });
    assert.notEqual(backgroundId, id);
    await assert.rejects(request("create", { workflow: "not-registered", model }), /Unknown assistant workflow/);
    const send = (requestId, content) => request("send", { id, requestId, content });
    assert.equal((await send("1", "first")).status, "done");
    await request("configure", { id, change: { instructions: "Current focus is the demo task." } });
    assert.equal((await send("2", "second")).status, "done");
    await request("abort", { id });
    await request("clear", { id });
    assert.equal((await send("3", "third")).status, "done");
    assert.equal((await request("send", {
      id: backgroundId,
      requestId: "background",
      content: "Run the test workflow independently",
    })).status, "done");
    assert.equal(faux.state.callCount, 4);
    await assert.rejects(request("clear", { id: -1 }), /Invalid conversation ID/);
  } finally {
    try {
      await service?.close();
    } finally {
      await rm(directory, { force: true, recursive: true });
    }
  }
});
