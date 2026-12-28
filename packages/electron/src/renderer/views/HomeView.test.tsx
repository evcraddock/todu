/**
 * @vitest-environment jsdom
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Project, Task, WeekPlanInput } from "@todu/core/browser";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeView } from "./HomeView.js";

const state = vi.hoisted(() => ({
  tasks: [] as Task[],
  projects: [] as Project[],
  weekPlan:
    vi.fn<(week: string) => { data: WeekPlanInput | null; isLoading?: boolean; error?: Error }>(),
  projectsLoading: false,
  projectsError: null as Error | null,
  checkHabit: vi.fn(),
  uncheckHabit: vi.fn(),
}));

vi.mock("./AssigneeDetail.js", () => ({
  AssigneeDetail: ({ actorId, onBack }: { actorId: string; onBack: () => void }) => (
    <div>
      Assignee {actorId}
      <button type="button" onClick={onBack}>
        Overview
      </button>
    </div>
  ),
}));

vi.mock("../hooks/useTodu.js", () => ({
  useActors: () => ({
    data: [
      { id: "actor-user", displayName: "User" },
      { id: "actor-old", displayName: "Former", archived: true },
    ],
  }),
  useTasks: ({ status }: { status: string }) => ({
    data: state.tasks.filter((task) => task.status === status),
  }),
  useWeekPlan: state.weekPlan,
  useProjects: () => ({
    data: state.projectsLoading ? undefined : state.projects,
    isLoading: state.projectsLoading,
    isError: !!state.projectsError,
    error: state.projectsError,
  }),
  useHabitList: () => ({ data: [{ id: "habit-1", title: "Daily habit" }] }),
  useHabitStreak: () => ({ data: { completedToday: false, current: 2 } }),
  useCheckHabit: () => ({ mutate: state.checkHabit, isPending: false }),
  useUncheckHabit: () => ({ mutate: state.uncheckHabit, isPending: false }),
}));

function makeTask(id: string, overrides: Partial<Task> = {}): Task {
  return {
    id: id as Task["id"],
    title: id,
    projectId: "proj-1" as Task["projectId"],
    status: "active",
    priority: "medium",
    labels: [],
    assigneeActorIds: [],
    assignees: [],
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
    ...overrides,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 9, 14, 12));
  state.tasks = [];
  state.projects = [makeProject("proj-1", { name: "Todu", priority: "medium" })];
  state.weekPlan.mockReset().mockReturnValue({ data: null });
  state.projectsLoading = false;
  state.projectsError = null;
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Overview weekly planning", () => {
  it("shows scheduled work in This Week and preserves navigation, priority, and habits", () => {
    state.tasks = [
      makeTask("Later this week", { priority: "low", scheduledDate: "2026-10-17" }),
      makeTask("Earlier week", { scheduledDate: "2026-09-28" }),
      makeTask("Unscheduled high", { priority: "high" }),
      makeTask("Next week", { scheduledDate: "2026-10-18" }),
      makeTask("Waiting task", { status: "waiting", scheduledDate: "2026-10-12" }),
      makeTask("Completed task", { status: "done", scheduledDate: "2026-10-12" }),
      makeTask("Canceled task", { status: "canceled", scheduledDate: "2026-10-12" }),
    ];
    const onNavigateToHabit = vi.fn();
    const onNavigateToTask = vi.fn();
    render(
      <HomeView
        onNavigateToHabit={onNavigateToHabit}
        onNavigateToTask={onNavigateToTask}
        onNavigateToProject={vi.fn()}
      />,
    );

    expect(screen.getByRole("heading", { name: /This Week/ })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /Next/ })).toBeNull();
    const scheduledTask = screen.getByRole("button", { name: /Later this week/ });
    expect(scheduledTask.textContent).toContain("low");
    expect(scheduledTask.textContent).toContain("Todu");
    expect(screen.getByRole("button", { name: /Earlier week/ }).textContent).not.toContain(
      "overdue",
    );
    for (const title of ["Unscheduled high", "Next week", "Completed task", "Canceled task"]) {
      expect(screen.queryByRole("button", { name: new RegExp(title) })).toBeNull();
    }
    fireEvent.click(scheduledTask);
    expect(onNavigateToTask).toHaveBeenCalledWith("Later this week");
    expect(screen.getByRole("heading", { name: /Waiting/ })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Today's Habits/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Daily habit" }));
    expect(onNavigateToHabit).toHaveBeenCalledWith("habit-1");
    onNavigateToHabit.mockClear();
    fireEvent.click(screen.getByTitle("Check in today"));
    expect(onNavigateToHabit).not.toHaveBeenCalled();
    expect(state.checkHabit).toHaveBeenCalledWith("habit-1");
  });

  it("opens the Sunday–Saturday plan on Sunday and retains unfinished earlier work", () => {
    vi.setSystemTime(new Date(2026, 9, 18, 12));
    state.tasks = [
      makeTask("Previous Saturday", { scheduledDate: "2026-10-17" }),
      makeTask("This Sunday", { scheduledDate: "2026-10-18" }),
      makeTask("This Monday", { scheduledDate: "2026-10-19" }),
      makeTask("This Saturday", { scheduledDate: "2026-10-24" }),
      makeTask("Next Sunday", { scheduledDate: "2026-10-25" }),
    ];
    render(
      <HomeView
        onNavigateToHabit={vi.fn()}
        onNavigateToTask={vi.fn()}
        onNavigateToProject={vi.fn()}
      />,
    );

    expect(screen.getByRole("heading", { name: /This Week/ }).textContent).toContain("4");
    for (const title of ["Previous Saturday", "This Sunday", "This Monday", "This Saturday"]) {
      expect(screen.getByRole("button", { name: new RegExp(title) })).toBeTruthy();
    }
    expect(screen.queryByRole("button", { name: /Next Sunday/ })).toBeNull();
  });

  it("preserves due-date section precedence without duplicating planned work", () => {
    state.tasks = [
      makeTask("Started", { status: "inprogress", scheduledDate: "2026-10-12" }),
      makeTask("Due today", { dueDate: "2026-10-14", scheduledDate: "2026-10-12" }),
      makeTask("Overdue", { dueDate: "2026-10-13", scheduledDate: "2026-10-12" }),
      makeTask("Coming soon", { dueDate: "2026-10-16", scheduledDate: "2026-10-12" }),
      makeTask("Weekly plan", { scheduledDate: "2026-10-17" }),
    ];
    render(
      <HomeView
        onNavigateToHabit={vi.fn()}
        onNavigateToTask={vi.fn()}
        onNavigateToProject={vi.fn()}
      />,
    );

    for (const task of state.tasks) {
      expect(screen.getAllByRole("button", { name: new RegExp(task.title) })).toHaveLength(1);
    }
    expect(screen.getByRole("heading", { name: /In Progress/ }).textContent).toContain("3");
    expect(screen.getByRole("heading", { name: /Coming Soon/ }).textContent).toContain("1");
    expect(screen.getByRole("heading", { name: /This Week/ }).textContent).toContain("1");
  });
});

function makeProject(id: string, overrides: Partial<Project> = {}): Project {
  return {
    id: id as Project["id"],
    name: id,
    status: "active",
    priority: "high",
    authorizedAssigneeActorIds: [],
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
    ...overrides,
  };
}

describe("Overview project focus", () => {
  const props = {
    onNavigateToProject: vi.fn(),
    onNavigateToTask: vi.fn(),
    onNavigateToHabit: vi.fn(),
  };
  const plan = (...ids: string[]): WeekPlanInput => ({
    minimum: "",
    focusProjects: ids.map((id) => ({ id, name: `Saved ${id}` })),
    taskIds: [],
  });

  it("opens this week’s selections in plan order regardless of priority or task activity", () => {
    state.projects = [
      makeProject("Other"),
      makeProject("Medium", { priority: "medium" }),
      makeProject("Low", { priority: "low", name: "Renamed" }),
    ];
    state.weekPlan.mockReturnValue({ data: plan("Low", "Medium") });
    const snapshot = structuredClone(state.projects);
    render(<HomeView {...props} />);

    expect(state.weekPlan).toHaveBeenCalledWith("2026-10-11");
    expect(screen.getByRole("heading", { name: /Project Focus/ }).textContent).toContain("2");
    expect(screen.queryByRole("button", { name: "Other" })).toBeNull();
    const cards = screen.getAllByRole("button", { name: /^(Renamed|Medium)$/ });
    expect(cards.map((card) => card.textContent)).toEqual(["Renamed", "Medium"]);
    fireEvent.click(cards[0]);
    expect(props.onNavigateToProject).toHaveBeenCalledWith("Low");
    expect(state.projects).toEqual(snapshot);
  });

  it("follows saved changes, not priority or status changes", () => {
    state.projects = [makeProject("First"), makeProject("Second")];
    state.weekPlan.mockReturnValue({ data: plan("First") });
    const { rerender } = render(<HomeView {...props} />);
    state.projects = [
      makeProject("First", { priority: "low", status: "done" }),
      makeProject("Second"),
    ];
    rerender(<HomeView {...props} />);
    expect(screen.getByRole("button", { name: "First" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Second" })).toBeNull();

    state.weekPlan.mockReturnValue({ data: plan("Second", "Removed") });
    rerender(<HomeView {...props} />);
    expect(screen.queryByRole("button", { name: "First" })).toBeNull();
    expect(screen.getByRole("button", { name: "Second" })).toBeTruthy();
    expect(screen.getByText("Saved Removed")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Saved Removed" })).toBeNull();
  });

  it("switches to the new plan at local Sunday midnight across a year boundary", () => {
    vi.setSystemTime(new Date(2027, 0, 2, 23, 59, 59));
    state.projects = [makeProject("Before"), makeProject("After")];
    state.weekPlan.mockImplementation((week) => ({
      data: week === "2026-12-27" ? plan("Before") : week === "2027-01-03" ? plan("After") : null,
    }));
    render(<HomeView {...props} />);
    expect(screen.getByRole("button", { name: "Before" })).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole("button", { name: "After" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Before" })).toBeNull();
  });

  it.each([null, plan()])("never substitutes high priority for missing selections (%j)", (data) => {
    state.projects = [makeProject("Other")];
    state.weekPlan.mockReturnValue({ data });
    render(<HomeView {...props} />);
    expect(screen.queryByRole("heading", { name: /Project Focus/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Other" })).toBeNull();
  });

  it("keeps tasks and habits available while the plan loads or fails", () => {
    state.tasks = [makeTask("Planned work", { scheduledDate: "2026-10-12" })];
    state.projects = [makeProject("Other")];
    state.weekPlan.mockReturnValue({ data: null, isLoading: true });
    const { rerender } = render(<HomeView {...props} />);
    expect(screen.getByText("Loading projects…")).toBeTruthy();
    state.weekPlan.mockReturnValue({ data: null, error: new Error("Plan unavailable") });
    rerender(<HomeView {...props} />);
    expect(screen.getByRole("alert").textContent).toContain("Plan unavailable");
    expect(screen.queryByRole("button", { name: "Other" })).toBeNull();
    expect(screen.getByRole("button", { name: /Planned work/ })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Today's Habits/ })).toBeTruthy();
  });

  it.each(["loading", "failure"])(
    "shows project %s without blocking tasks or habits",
    (condition) => {
      state.weekPlan.mockReturnValue({ data: plan("proj-1") });
      state.projectsLoading = condition === "loading";
      state.projectsError = condition === "failure" ? new Error("Daemon query failed") : null;
      state.tasks = [makeTask("Planned work", { scheduledDate: "2026-10-12" })];
      render(
        <HomeView
          onNavigateToHabit={vi.fn()}
          onNavigateToTask={vi.fn()}
          onNavigateToProject={vi.fn()}
        />,
      );
      expect(screen.getByRole("heading", { name: /Project Focus/ })).toBeTruthy();
      expect(screen.getByRole("button", { name: /Planned work/ })).toBeTruthy();
      expect(screen.getByRole("heading", { name: /Today's Habits/ })).toBeTruthy();
      if (condition === "loading") {
        expect(screen.getByText("Loading projects…")).toBeTruthy();
      } else {
        expect(screen.getByRole("alert").textContent).toContain("Failed to load projects");
        expect(screen.getByRole("alert").textContent).toContain("Daemon query failed");
      }
    },
  );
});

it("shows assignees and opens their details without opening the task", () => {
  state.tasks = [
    makeTask("Assigned work", {
      status: "inprogress",
      assigneeActorIds: ["actor-user", "actor-old"] as Task["assigneeActorIds"],
    }),
    makeTask("Legacy work", { status: "inprogress", assignees: ["Legacy name"] }),
    makeTask("Unassigned work", { status: "inprogress" }),
  ];
  const onNavigateToTask = vi.fn();
  render(
    <HomeView
      onNavigateToHabit={vi.fn()}
      onNavigateToProject={vi.fn()}
      onNavigateToTask={onNavigateToTask}
    />,
  );
  expect(screen.getByText("Former (archived)")).toBeTruthy();
  expect(screen.getByText("Legacy name")).toBeTruthy();
  expect(screen.getByText("-")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "User", exact: true }));
  expect(screen.getByText("Assignee actor-user")).toBeTruthy();
  expect(onNavigateToTask).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Overview", exact: true }));
  const row = screen.getByRole("button", { name: /Assigned work/ });
  fireEvent.keyDown(row, { key: "Enter" });
  expect(onNavigateToTask).toHaveBeenCalledWith("Assigned work");
});
