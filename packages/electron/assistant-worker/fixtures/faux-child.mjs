import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider } from "@earendil-works/pi-ai/providers/faux";
import { serveAssistant } from "../channel.mjs";
import { openAssistantService } from "../service.mjs";

const model = fauxProvider({ provider: "worker-test", models: [{ id: "mock" }] });
const models = createModels();
models.setProvider(model.provider);
model.setResponses([fauxAssistantMessage("hello from the worker")]);
const service = await openAssistantService({ directory: process.argv[2], models });
const close = serveAssistant(
  {
    listen(listener) {
      process.on("message", listener);
      return () => process.off("message", listener);
    },
    send(message) {
      process.send?.(message);
    },
  },
  service,
);
process.on("disconnect", close);
