import type { ReactNode } from "react";
import { AgentView } from "../views/AgentView.js";
import { Icon } from "./Icon.js";

interface AgentPaneProps {
  visible: boolean;
  width: number;
  isDragging: boolean;
  onDragStart: (e: React.MouseEvent) => void;
  onClose: () => void;
  planning: boolean;
  onPlanningTarget: (element: HTMLDivElement | null) => void;
}

export function AgentPane({
  visible,
  width,
  isDragging,
  onDragStart,
  onClose,
  planning,
  onPlanningTarget,
}: AgentPaneProps): ReactNode {
  const style: React.CSSProperties = visible
    ? { width, minWidth: width }
    : { width: 0, minWidth: 0, display: "none" };

  const className = ["agent-pane", isDragging ? "agent-pane-dragging" : ""]
    .filter(Boolean)
    .join(" ");

  return (
    <aside className={className} style={style}>
      <div
        className="agent-pane-resize-handle"
        onMouseDown={onDragStart}
        role="separator"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label="Resize agent pane"
      />
      <div className="agent-pane-content">
        <div className="agent-view" hidden={planning}>
          <AgentView onClose={onClose} />
        </div>
        <section
          className="agent-view planning-assistant"
          hidden={!planning}
          aria-label="Planning Assistant"
        >
          <div className="agent-header">
            <h2 className="view-title">Planning Assistant</h2>
            <button
              type="button"
              className="btn-icon agent-close-btn btn-with-icon"
              onClick={onClose}
              aria-label="Close Planning Assistant"
            >
              <Icon name="cancel" />
            </button>
          </div>
          <div className="planning-assistant-content" ref={onPlanningTarget} />
        </section>
      </div>
    </aside>
  );
}
