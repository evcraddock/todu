import type { ReactNode, Ref } from "react";
import { useAgentModelLabel } from "../hooks/useAgentModelLabel.js";
import { Icon } from "./Icon.js";

export function AgentComposer({
  value,
  onChange,
  onSend,
  onStop,
  disabled = false,
  readOnly = false,
  placeholder = "Type a message…",
  label = "Message agent",
  maxLength,
  inputRef,
  shortcut,
}: {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop?: () => void;
  disabled?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  label?: string;
  maxLength?: number;
  inputRef?: Ref<HTMLTextAreaElement>;
  shortcut?: ReactNode;
}) {
  const model = useAgentModelLabel();
  function send() {
    if (!onStop && !disabled && value.trim()) onSend();
  }

  return (
    <form
      className="agent-composer"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <div className="agent-composer-input">
        <textarea
          ref={inputRef}
          aria-label={label}
          placeholder={placeholder}
          value={value}
          maxLength={maxLength}
          disabled={readOnly}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              send();
            }
          }}
        />
        <div className="agent-composer-actions">
          {shortcut}
          {onStop ? (
            <button
              type="button"
              className="btn-icon agent-composer-action agent-composer-stop"
              onClick={onStop}
              aria-label="Stop"
              title="Stop"
            >
              <Icon name="stop" size={16} />
            </button>
          ) : (
            <button
              type="submit"
              className="btn-icon agent-composer-action"
              aria-label="Send"
              title="Send"
              disabled={disabled || !value.trim()}
            >
              <Icon name="up" size={16} />
            </button>
          )}
        </div>
      </div>
      {model && (
        <span className="agent-composer-model" title={model}>
          {model}
        </span>
      )}
    </form>
  );
}
