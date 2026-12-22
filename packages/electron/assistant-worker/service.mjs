import { BACKGROUND_CONTEXT as context } from "@earendil-works/chord/context";
import { openRuntime } from "./runtime.mjs";

export async function openAssistantService({ workflows = new Map(), ...options }) {
  const runtime = await openRuntime(options);
  async function conversation(id) {
    if (!Number.isSafeInteger(id) || id < 0) throw new Error("Invalid conversation ID.");
    const conversation = await runtime.harness.conversation(id, context);
    if (!conversation) throw new Error("Conversation not found.");
    return conversation;
  }
  return {
    async request(request) {
      switch (request.method) {
        case "create": {
          const { workflow, model, instructions } = request.params;
          const definition = workflow === undefined ? undefined : workflows.get(workflow);
          if (workflow !== undefined && !definition) throw new Error("Unknown assistant workflow.");
          const result = await runtime.createConversation({
            model,
            instructions: instructions ?? definition?.instructions,
            extensions: definition?.extensions,
          });
          return result.id;
        }
        case "configure":
          await (await conversation(request.params.id)).configure(request.params.change, context);
          return null;
        case "send": {
          const { id, requestId, content } = request.params;
          const target = await conversation(id);
          const submission = await target.submit({ type: "input", requestId, content }, context);
          return submission.wait(context);
        }
        case "abort":
          await (await conversation(request.params.id)).abort(context);
          return null;
        case "clear": {
          const target = await conversation(request.params.id);
          await target.abort(context);
          await target.waitForIdle(context);
          await target.reset(undefined, context);
          return null;
        }
        default:
          throw new Error("Unknown assistant operation.");
      }
    },
    close: () => runtime.close(),
  };
}
