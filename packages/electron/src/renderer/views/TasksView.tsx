import type { TaskFilter } from "@todu/core/browser";
import { type ReactNode, useEffect, useState } from "react";
import type { ReviewTaskScope } from "../types/window.js";
import { CreateTaskDialog } from "./CreateTaskDialog.js";
import { TaskDetail } from "./TaskDetail.js";
import { TaskList } from "./TaskList.js";

/**
 * Top-level task view — manages navigation between list, detail, and create.
 * `triggerCreateTask` is a counter — incrementing it opens the create dialog.
 * `externalFilter` is set by agent ui-actions to apply filters from the chat pane.
 */
export function TasksView({
  triggerCreateTask = 0,
  externalFilter,
  reviewTaskScope,
  onBackToPlan,
  focusTaskId,
  onFocusConsumed,
  returnToHome,
  onNavigateHome,
}: {
  triggerCreateTask?: number;
  externalFilter?: TaskFilter | null;
  reviewTaskScope?: ReviewTaskScope;
  onBackToPlan?: () => void;
  focusTaskId?: string | null;
  onFocusConsumed?: () => void;
  returnToHome?: boolean;
  onNavigateHome?: () => void;
}): ReactNode {
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [selectedFromHome, setSelectedFromHome] = useState(false);
  const [showCreateDialog, setShowCreateDialog] = useState(false);

  // Open create dialog when triggered externally (tray menu, shortcut)
  useEffect(() => {
    if (triggerCreateTask > 0) {
      setSelectedTaskId(null);
      setShowCreateDialog(true);
    }
  }, [triggerCreateTask]);

  // Navigate to task detail when agent creates a task
  useEffect(() => {
    if (focusTaskId) {
      setSelectedTaskId(focusTaskId);
      setSelectedFromHome(!!returnToHome);
      onFocusConsumed?.();
    }
  }, [focusTaskId, onFocusConsumed, returnToHome]);

  if (selectedTaskId) {
    return (
      <TaskDetail
        taskId={selectedTaskId}
        backLabel={selectedFromHome && onNavigateHome ? "Overview" : "Tasks"}
        onBack={() => {
          if (selectedFromHome && onNavigateHome) onNavigateHome();
          else setSelectedTaskId(null);
        }}
      />
    );
  }

  return (
    <>
      <TaskList
        onSelectTask={(id) => {
          setSelectedFromHome(false);
          setSelectedTaskId(id);
        }}
        onCreateTask={() => setShowCreateDialog(true)}
        externalFilter={externalFilter}
        reviewTaskScope={reviewTaskScope}
        onBackToPlan={onBackToPlan}
      />
      {showCreateDialog && <CreateTaskDialog onClose={() => setShowCreateDialog(false)} />}
    </>
  );
}
