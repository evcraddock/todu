import type { PlanningChatInput, QuarterGoalChatReply } from "@todu/core";
import { useLayoutEffect, useRef, useState } from "react";
import { AgentComposer } from "./AgentComposer.js";
import { MarkdownEditor } from "./MarkdownEditor.js";

const prompts = {
  category: {
    introduction: "Talk through what deserves attention in this area of your life this week.",
    proposal: "Suggested intention",
    placeholder: "Ask about this Life Category…",
    starter: "Suggest one realistic intention for this Life Category this week.",
    action: "Suggest an intention",
  },
  project: {
    introduction: "Talk through what would move this project forward this week.",
    proposal: "Suggested outcome",
    placeholder: "Ask about this project…",
    starter: "Suggest one realistic outcome for this Focus Project this week.",
    action: "Suggest an outcome",
  },
  minimum: {
    introduction: "Talk through what has to happen for this week to count as a success.",
    proposal: "Suggested minimum",
    placeholder: "Ask about this week…",
    starter: "Suggest a realistic Minimum Successful Week.",
    action: "Suggest a minimum",
  },
  quarter: {
    introduction:
      "Talk through what you want this quarter, or ask how you’ll know you made progress.",
    proposal: "Suggested goal",
    placeholder: "Ask a question about this goal…",
    starter: "Suggest a goal and a concrete sign of progress for this quarter.",
    action: "Suggest a goal",
  },
};

export function GoalPlanningChat({
  context,
  onUse,
}: {
  context: PlanningChatInput extends infer Input
    ? Input extends PlanningChatInput
      ? Omit<Input, "messages">
      : never
    : never;
  onUse: (field: "outcome" | "success", value: string) => void;
}) {
  const forWeek = context.mode === "weekly-minimum";
  const prompt = !forWeek
    ? prompts.quarter
    : context.activeCategory
      ? prompts.category
      : context.activeProject
        ? prompts.project
        : prompts.minimum;
  const [messages, setMessages] = useState<
    Array<{
      id: number;
      role: "user" | "assistant";
      text: string;
      proposal?: QuarterGoalChatReply;
    }>
  >([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [stopping, setStopping] = useState(false);
  const request = useRef<string | null>(null);
  async function stop() {
    const requestId = request.current;
    if (!requestId || stopping) return;
    setStopping(true);
    try {
      await window.todu.planning.abortGoalChat(requestId);
    } catch {
      if (request.current === requestId) {
        setStopping(false);
        setError("Couldn’t stop the reply. Try again.");
      }
    }
  }
  const transcript = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Follow new chat content, not edits to the composer.
  useLayoutEffect(() => {
    if (transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [messages, sending, error]);
  async function send(starter?: string) {
    const text = starter ?? input.trim();
    if (!text || request.current) return;
    const requestId = crypto.randomUUID();
    request.current = requestId;
    const thread = [...messages, { id: messages.length, role: "user" as const, text }];
    setMessages(thread);
    if (!starter) setInput("");
    setSending(true);
    setError("");
    try {
      const reply = await window.todu.planning.goalChat(
        {
          ...context,
          messages: thread.slice(-12).map(({ role, text }) => ({ role, text })),
        },
        requestId,
      );
      if (reply === null) {
        setMessages(messages);
        if (!starter) setInput((draft) => draft || text);
        return;
      }
      setMessages([
        ...thread,
        { id: thread.length, role: "assistant", text: reply.reply, proposal: reply },
      ]);
    } catch (failure) {
      setMessages(messages);
      if (!starter) setInput((draft) => draft || text);
      setError(
        failure instanceof Error
          ? failure.message.replace(/^Error invoking remote method '[^']+': Error: /, "")
          : "Goal chat couldn’t respond. Try again.",
      );
    } finally {
      request.current = null;
      setSending(false);
      setStopping(false);
    }
  }

  return (
    <div className="goal-planning-chat">
      <p className="planning-assistant-scope">{context.section}</p>
      <div
        ref={transcript}
        className="goal-chat-thread"
        role="log"
        aria-label={forWeek ? "Weekly planning chat messages" : "Goal chat messages"}
      >
        {messages.length === 0 && <p>{prompt.introduction}</p>}
        {messages.map((message) => (
          <article
            key={message.id}
            className={`goal-chat-message goal-chat-message--${message.role}`}
          >
            <strong>{message.role === "user" ? "You" : "Assistant"}</strong>
            {message.role === "user" ? (
              <p>{message.text}</p>
            ) : (
              <MarkdownEditor value={message.text} editable={false} />
            )}
            {message.proposal?.goal && (
              <div className="goal-chat-proposal">
                <strong>{prompt.proposal}</strong>
                <p>{message.proposal.goal}</p>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => onUse("outcome", message.proposal?.goal ?? "")}
                >
                  {forWeek ? "Use suggestion" : "Use goal"}
                </button>
              </div>
            )}
            {!forWeek && message.proposal?.signOfProgress && (
              <div className="goal-chat-proposal">
                <strong>Suggested sign of progress</strong>
                <p>{message.proposal.signOfProgress}</p>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => onUse("success", message.proposal?.signOfProgress ?? "")}
                >
                  Use sign of progress
                </button>
              </div>
            )}
          </article>
        ))}
        {sending && (
          <p className="quarter-review-progress" role="status">
            <span className="quarter-review-spinner" aria-hidden="true" />
            {stopping ? "Stopping…" : "Thinking…"}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
      <AgentComposer
        label={forWeek ? "Message planning assistant" : "Message goal assistant"}
        placeholder={prompt.placeholder}
        value={input}
        onChange={setInput}
        onSend={() => void send()}
        onStop={sending ? () => void stop() : undefined}
        disabled={sending}
        maxLength={4000}
        shortcut={
          <button
            type="button"
            className="btn btn-secondary goal-chat-starter"
            disabled={sending}
            onClick={() => void send(prompt.starter)}
          >
            {prompt.action}
          </button>
        }
      />
    </div>
  );
}
