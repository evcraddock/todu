import { BACKGROUND_CONTEXT as context } from "@earendil-works/chord/context";
import { openRuntime } from "./runtime.mjs";

export async function openAssistantService({ workflows = new Map(), ...options }) {
  const runtime = await openRuntime(options);
  const activeGoalChats = new Map();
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
        case "abort-goal-chat": {
          const job = activeGoalChats.get(request.params.requestId);
          if (!job) return null;
          job.cancelled = true;
          const prepared = await job.prepared.catch(() => null);
          if (prepared?.submission) await prepared.target.abort(context);
          return null;
        }
        case "goal-chat":
        case "weekly-review":
        case "quarterly-evidence":
        case "review": {
          const { model, requestId, content } = request.params;
          const goalChat = request.method === "goal-chat";
          const chatWorkflow = request.params.workflow === "weekly-minimum-chat"
            ? "weekly-minimum-chat" : "quarterly-goal-chat";
          const reviewWorkflow = request.method === "review" ? "quarterly-review" : request.method;
          const workflow = workflows.get(goalChat ? chatWorkflow : reviewWorkflow);
          if (!workflow) throw new Error("The planning assistant is unavailable.");
          const job = { cancelled: false, prepared: null };
          if (goalChat) {
            if (activeGoalChats.has(requestId)) throw new Error("Goal chat already running.");
            activeGoalChats.set(requestId, job);
          }
          job.prepared = (async () => {
            const target = await runtime.createConversation({
              model, instructions: workflow.instructions, extensions: workflow.extensions,
            });
            if (job.cancelled) return { target };
            const submission = await target.submit({ type: "input", requestId, content }, context);
            return { target, submission };
          })();
          try {
            const { target, submission } = await job.prepared;
            if (!submission) return null;
            const result = await submission.wait(context);
            if (job.cancelled) return null;
            if (result.status !== "done") throw new Error(result.detail || "The review model did not finish.");
            const page = await target.entries({ order: "descending" }, 20, undefined, context);
            if (job.cancelled) return null;
            const answer = page.items.flatMap((entry) => entry.model ?? [])
              .find((message) => message.role === "assistant" && message.stopReason === "stop");
            const markdown = answer?.content.filter((part) => part.type === "text")
              .map((part) => part.text).join("\n").trim();
            if (!markdown) throw new Error("The review model did not return text.");
            return goalChat ? markdown : { markdown, promptVersion: workflow.version };
          } finally {
            if (goalChat) activeGoalChats.delete(requestId);
          }
        }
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
