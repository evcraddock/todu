import { QueryClientProvider } from "@tanstack/react-query";
import type { HabitFilter, ProjectFilter, RecurringFilter, TaskFilter } from "@todu/core/browser";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { AgentPane } from "./components/AgentPane.js";
import { Placeholder } from "./components/Placeholder.js";
import { Sidebar } from "./components/Sidebar.js";
import { StatusBar } from "./components/StatusBar.js";
import { ToastContainer } from "./components/ToastContainer.js";
import { useAgentPane } from "./hooks/useAgentPane.js";
import { useSidebar } from "./hooks/useSidebar.js";
import { type ThemePreference, useTheme } from "./hooks/useTheme.js";
import { queryClient, setupChangeListener } from "./lib/query-client.js";
import type { ReviewTaskScope } from "./types/window.js";
import { AssigneesView } from "./views/AssigneesView.js";
import { HabitsView } from "./views/HabitsView.js";
import { HomeView } from "./views/HomeView.js";
import { JournalView } from "./views/JournalView.js";
import { LabelsView } from "./views/LabelsView.js";
import { ProjectsView } from "./views/ProjectsView.js";
import { RecurringView } from "./views/RecurringView.js";
import { ReviewView } from "./views/ReviewView.js";
import { SettingsView } from "./views/SettingsView.js";
import { TasksView } from "./views/TasksView.js";

function ViewRouter({
  activeView,
  onNavigateToEntity,
  reviewTaskScope,
  onViewReviewTasks,
  onBackToPlan,
  triggerCreateTask,
  agentTaskFilter,
  agentProjectFilter,
  agentHabitFilter,
  agentRecurringFilter,
  focusTaskId,
  onFocusTaskConsumed,
  focusProjectId,
  onFocusProjectConsumed,
  focusHabitId,
  onFocusHabitConsumed,
  habitFromHome,
  projectFromHome,
  taskFromHome,
  onNavigateHome,
  themePreference,
  onThemeChange,
}: {
  activeView: string;
  onNavigateToEntity: (entityType: string, entityId: string, source?: string) => void;
  reviewTaskScope: ReviewTaskScope | null;
  onViewReviewTasks: (scope: ReviewTaskScope) => void;
  onBackToPlan: () => void;
  triggerCreateTask: number;
  agentTaskFilter: TaskFilter | null;
  agentProjectFilter: ProjectFilter | null;
  agentHabitFilter: HabitFilter | null;
  agentRecurringFilter: RecurringFilter | null;
  focusTaskId: string | null;
  onFocusTaskConsumed: () => void;
  focusProjectId: string | null;
  onFocusProjectConsumed: () => void;
  focusHabitId: string | null;
  onFocusHabitConsumed: () => void;
  habitFromHome: boolean;
  projectFromHome: boolean;
  taskFromHome: boolean;
  onNavigateHome: () => void;
  themePreference: ThemePreference;
  onThemeChange: (pref: ThemePreference) => void;
}): ReactNode {
  switch (activeView) {
    case "home":
      return (
        <HomeView
          onNavigateToTask={(id) => onNavigateToEntity("task", id, "home")}
          onNavigateToProject={(id) => onNavigateToEntity("project", id, "home")}
          onNavigateToHabit={(id) => onNavigateToEntity("habit", id, "home")}
        />
      );
    case "projects":
      return (
        <ProjectsView
          externalFilter={agentProjectFilter}
          focusProjectId={focusProjectId}
          onFocusConsumed={onFocusProjectConsumed}
          returnToHome={projectFromHome}
          onNavigateHome={onNavigateHome}
        />
      );
    case "review-tasks":
      return reviewTaskScope ? (
        <TasksView
          key={reviewTaskScope.projectId}
          reviewTaskScope={reviewTaskScope}
          onBackToPlan={onBackToPlan}
        />
      ) : null;
    case "tasks":
      return (
        <TasksView
          triggerCreateTask={triggerCreateTask}
          externalFilter={agentTaskFilter}
          focusTaskId={focusTaskId}
          onFocusConsumed={onFocusTaskConsumed}
          returnToHome={taskFromHome}
          onNavigateHome={onNavigateHome}
        />
      );
    case "habits":
      return (
        <HabitsView
          externalFilter={agentHabitFilter}
          focusHabitId={focusHabitId}
          onFocusConsumed={onFocusHabitConsumed}
          returnToHome={habitFromHome}
          onNavigateHome={onNavigateHome}
        />
      );
    case "recurring":
      return <RecurringView externalFilter={agentRecurringFilter} />;
    case "review":
      return <ReviewView key="review" />;
    case "plan":
      return (
        <ReviewView
          key="plan"
          mode="Plan"
          onOpenProject={(id) => onNavigateToEntity("project", id)}
          onViewTasks={onViewReviewTasks}
        />
      );
    case "journal":
      return <JournalView />;
    case "assignees":
      return <AssigneesView />;
    case "labels":
      return <LabelsView />;
    case "settings":
      return <SettingsView themePreference={themePreference} onThemeChange={onThemeChange} />;
    default:
      return <Placeholder title="Unknown" />;
  }
}

export function App(): ReactNode {
  const [activeView, setActiveView] = useState("home");
  const [reviewTaskScope, setReviewTaskScope] = useState<ReviewTaskScope | null>(null);
  const [planningAvailable, setPlanningAvailable] = useState(false);
  const selectedView =
    !planningAvailable &&
    (activeView === "review" || activeView === "plan" || activeView === "review-tasks")
      ? "home"
      : activeView;
  const [triggerCreateTask, setTriggerCreateTask] = useState(0);
  const [agentTaskFilter, setAgentTaskFilter] = useState<TaskFilter | null>(null);
  const [agentProjectFilter, setAgentProjectFilter] = useState<ProjectFilter | null>(null);
  const [agentHabitFilter, setAgentHabitFilter] = useState<HabitFilter | null>(null);
  const [agentRecurringFilter, setAgentRecurringFilter] = useState<RecurringFilter | null>(null);
  const [focusTaskId, setFocusTaskId] = useState<string | null>(null);
  const [focusProjectId, setFocusProjectId] = useState<string | null>(null);
  const [focusHabitId, setFocusHabitId] = useState<string | null>(null);
  const [habitFromHome, setHabitFromHome] = useState(false);
  const [projectFromHome, setProjectFromHome] = useState(false);
  const [taskFromHome, setTaskFromHome] = useState(false);
  const theme = useTheme();
  const sidebar = useSidebar();
  const agentPane = useAgentPane();

  useEffect(() => {
    const cleanup = setupChangeListener();
    return cleanup;
  }, []);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function refreshPlanningAvailability() {
      let available = false;
      try {
        available = (await window.todu.planning.available()) === true;
      } catch {
        // An unavailable daemon or worker status must not enable Planning.
      }
      if (stopped) return;
      setPlanningAvailable(available);
      if (!available) {
        setActiveView((view) => (view === "review" || view === "plan" ? "home" : view));
      }
      timer = setTimeout(refreshPlanningAvailability, 3_000);
    }
    void refreshPlanningAvailability();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  // Listen for UI actions from agent tools (e.g., list_tasks → navigate to Tasks with filter)
  useEffect(() => {
    const cleanup = window.todu.on("todu:ui-action", (data) => {
      const uiAction = data as { action: string; filter?: Record<string, unknown> };
      if (uiAction.action === "show_tasks") {
        setActiveView("tasks");
        setAgentTaskFilter((uiAction.filter as TaskFilter) ?? {});
      } else if (uiAction.action === "show_projects") {
        setActiveView("projects");
        setAgentProjectFilter((uiAction.filter as ProjectFilter) ?? {});
      } else if (uiAction.action === "show_habits") {
        setActiveView("habits");
        setAgentHabitFilter((uiAction.filter as HabitFilter) ?? {});
      } else if (uiAction.action === "show_recurring") {
        setActiveView("recurring");
        setAgentRecurringFilter((uiAction.filter as RecurringFilter) ?? {});
      } else if (uiAction.action === "show_task_detail") {
        const { taskId } = uiAction as { action: string; taskId?: string };
        if (taskId) {
          setActiveView("tasks");
          setFocusTaskId(taskId);
        }
      }
    });
    return cleanup;
  }, []);

  // Listen for actions from the main process (tray menu, etc.)
  useEffect(() => {
    const cleanup = window.todu.on("todu:action", (data) => {
      const action = data as string;
      if (action === "new-task") {
        setActiveView("tasks");
        setTriggerCreateTask((c) => c + 1);
      }
    });
    return cleanup;
  }, []);

  // In-app keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;

      // Ctrl/Cmd+N — new task
      if (mod && e.key === "n") {
        e.preventDefault();
        setActiveView("tasks");
        setTriggerCreateTask((c) => c + 1);
      }

      // Ctrl/Cmd+B — toggle sidebar
      if (mod && e.key === "b") {
        e.preventDefault();
        sidebar.toggleHidden();
      }

      // Ctrl/Cmd+J — toggle agent pane
      if (mod && e.key === "j") {
        e.preventDefault();
        agentPane.toggle();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [sidebar.toggleHidden, agentPane.toggle]);

  const handleNavigateToEntity = useCallback(
    (entityType: string, entityId: string, source?: string) => {
      switch (entityType) {
        case "task":
          setTaskFromHome(source === "home");
          setFocusTaskId(entityId);
          setActiveView("tasks");
          break;
        case "project":
          setProjectFromHome(source === "home");
          setFocusProjectId(entityId);
          setActiveView("projects");
          break;
        case "habit":
          setHabitFromHome(source === "home");
          setFocusHabitId(entityId);
          setActiveView("habits");
          break;
        default:
          break;
      }
    },
    [],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <div className="app-layout">
        <Sidebar
          planningAvailable={planningAvailable}
          activeView={selectedView === "review-tasks" ? "tasks" : selectedView}
          onNavigate={setActiveView}
          mode={sidebar.mode}
          cssWidth={sidebar.cssWidth}
          onToggleCollapse={sidebar.toggleCollapse}
          onDragStart={sidebar.onDragStart}
          agentPaneVisible={agentPane.visible}
          onToggleAgentPane={agentPane.toggle}
        />
        <main className="content-area">
          <ViewRouter
            activeView={selectedView}
            onNavigateToEntity={handleNavigateToEntity}
            reviewTaskScope={reviewTaskScope}
            onViewReviewTasks={(scope) => {
              setReviewTaskScope(scope);
              setActiveView("review-tasks");
            }}
            onBackToPlan={() => setActiveView("plan")}
            triggerCreateTask={triggerCreateTask}
            agentTaskFilter={agentTaskFilter}
            agentProjectFilter={agentProjectFilter}
            agentHabitFilter={agentHabitFilter}
            agentRecurringFilter={agentRecurringFilter}
            focusTaskId={focusTaskId}
            onFocusTaskConsumed={() => setFocusTaskId(null)}
            focusProjectId={focusProjectId}
            onFocusProjectConsumed={() => setFocusProjectId(null)}
            focusHabitId={focusHabitId}
            onFocusHabitConsumed={() => setFocusHabitId(null)}
            habitFromHome={habitFromHome}
            projectFromHome={projectFromHome}
            taskFromHome={taskFromHome}
            onNavigateHome={() => setActiveView("home")}
            themePreference={theme.preference}
            onThemeChange={theme.setPreference}
          />
        </main>
        <AgentPane
          visible={agentPane.visible}
          width={agentPane.cssWidth}
          isDragging={agentPane.isDragging}
          onDragStart={agentPane.onDragStart}
          onClose={agentPane.hide}
        />
      </div>
      <StatusBar />
      <ToastContainer />
    </QueryClientProvider>
  );
}
