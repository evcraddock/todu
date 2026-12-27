import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { on, once } from "node:events";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fauxAssistantMessage, fauxProvider } from "@earendil-works/pi-ai/providers/faux";
import { createModels } from "@earendil-works/pi-ai/models";

export async function afterPack({ appOutDir, packager }) {
  await validateAssistantWorker(packager.getResourcesDir(appOutDir));
}

export async function validateAssistantWorker(
  resources,
  execPath = process.execPath,
  evidence = {},
) {
  const root = path.join(resources, "assistant-worker");
  const manifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
  for (const [name, version] of Object.entries(manifest.dependencies)) {
    const file = path.join(root, "node_modules", name, "package.json");
    const dependency = JSON.parse(await readFile(file, "utf8"));
    assert.equal(dependency.version, version, `Packaged assistant dependency mismatch: ${name}`);
  }

  // Do not let the checkout's ancestor node_modules hide missing transitive dependencies.
  const fixture = await mkdtemp(path.join(os.tmpdir(), "todu-assistant-check-"));
  try {
    const isolated = path.join(fixture, "assistant-worker");
    await cp(root, isolated, { recursive: true });
    const report = await runReview(isolated, fixture, execPath, evidence);
    console.log("Packaged assistant completed a synthetic weekly review.");
    return report;
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
}

async function runReview(root, fixture, execPath, evidence) {
  const fake = fauxProvider({
    provider: "desktop-check",
    models: [{ id: "mock" }],
    tokensPerSecond: Infinity,
  });
  const models = createModels();
  models.setProvider(fake.provider);
  const markdown = JSON.stringify({
    overview: "Fixture review",
    categories: [],
    projects: [],
    journal: "No entries.",
    lookingAhead: "Check the next week.",
  });
  fake.setResponses([fauxAssistantMessage(markdown)]);
  const child = fork(path.join(root, "worker.mjs"), [], {
    cwd: fixture,
    execPath,
    execArgv: [],
    env: { HOME: fixture, ELECTRON_RUN_AS_NODE: "1", PATH: process.env.PATH },
    // The host and Electron can use different V8 wire formats.
    serialization: "json",
    silent: true,
  });
  const messages = on(child, "message", { close: ["exit"] });
  const exit = once(child, "exit");
  let stderr = "";
  child.stdout.resume();
  child.stderr.on("data", (data) => {
    stderr += data;
  });
  const timeout = setTimeout(() => child.kill(), 30_000);
  try {
    const receive = async () => {
      const next = await messages.next();
      if (next.done)
        throw new Error(`Packaged assistant stopped before completing a review: ${stderr}`);
      return next.value[0];
    };
    child.send({ type: "init", directory: path.join(fixture, "store"), tools: [] });
    const ready = await receive();
    assert.equal(ready.type, "ready", ready.error);
    child.send({ type: "model", model: fake.getModel() });
    child.send({
      type: "request",
      id: "review",
      method: "weekly-review",
      params: {
        requestId: "fixture-review",
        model: { provider: "desktop-check", modelId: "mock" },
        content: JSON.stringify({
          originalPlan: null,
          quarterlyPlan: null,
          categories: [],
          projects: [],
          evidence,
        }),
      },
    });
    const call = await receive();
    assert.equal(call.type, "host-request", call.error);
    assert.equal(call.method, "stream");
    const stream = models.streamSimple(fake.getModel(), call.params.input, call.params.options);
    for await (const event of stream) child.send({ type: "host-event", id: call.id, event });
    child.send({ type: "host-response", id: call.id, result: await stream.result() });
    // Durable can cancel the completed stream before the host response arrives.
    let reply = await receive();
    if (reply.type === "host-cancel" && reply.id === call.id) reply = await receive();
    assert.equal(reply.type, "response", reply.error);
    assert.equal(reply.id, "review");
    assert.equal(reply.result?.markdown, markdown, reply.error);
    assert.equal(reply.result.promptVersion, "weekly-review-v2");
    child.send({ type: "request", id: "close", method: "close", params: {} });
    const done = await receive();
    assert.equal(done.id, "close");
    assert.equal(done.error, undefined);
    child.disconnect();
    const [code] = await exit;
    assert.equal(code, 0, stderr);
    return {
      ...JSON.parse(reply.result.markdown),
      modelId: fake.getModel().id,
      generatedAt: new Date().toISOString(),
    };
  } finally {
    clearTimeout(timeout);
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exit;
  }
}
