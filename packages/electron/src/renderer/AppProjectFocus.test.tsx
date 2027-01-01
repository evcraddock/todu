/**
 * @vitest-environment jsdom
 */
import { onlineManager } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { TaskFilter, TaskStatus } from "@todu/core/browser";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App.js";
import { queryClient } from "./lib/query-client.js";

vi.mock("./views/HomeView.js", () => ({
  HomeView: ({
    onNavigateToProject,
    onNavigateToHabit,
    onNavigateToTask,
  }: {
    onNavigateToProject: (id: string) => void;
    onNavigateToHabit: (id: string) => void;
    onNavigateToTask: (id: string) => void;
  }) => (
    <>
      <button type="button" onClick={() => onNavigateToTask("task-a")}>
        Open home task
      </button>
      <button type="button" onClick={() => onNavigateToHabit("habit-a")}>
        Open home habit
      </button>
      <button type="button" onClick={() => onNavigateToProject("project-a")}>
        Focus A
      </button>
      <button type="button" onClick={() => onNavigateToProject("project-b")}>
        Focus B
      </button>
    </>
  ),
}));
vi.mock("./views/ProjectDetail.js", () => ({
  ProjectDetail: ({ projectId, onBack }: { projectId: string; onBack: () => void }) => (
    <>
      <h2>Project detail: {projectId}</h2>
      <button type="button" onClick={onBack}>
        Back to project list
      </button>
    </>
  ),
}));
vi.mock("./views/ProjectList.js", () => ({
  ProjectList: ({ onSelectProject }: { onSelectProject: (id: string) => void }) => (
    <>
      <h2>Project list</h2>
      <button type="button" onClick={() => onSelectProject("project-c")}>
        Open list project
      </button>
    </>
  ),
}));
vi.mock("./views/CreateProjectDialog.js", () => ({ CreateProjectDialog: () => null }));
vi.mock("./views/CreateTaskDialog.js", () => ({ CreateTaskDialog: () => null }));
vi.mock("./views/TaskDetail.js", () => ({
  TaskDetail: ({ taskId, onBack }: { taskId: string; onBack: () => void }) => (
    <>
      <h2>Task detail: {taskId}</h2>
      <button type="button" onClick={onBack}>
        Back from task
      </button>
    </>
  ),
}));
vi.mock("./views/TaskList.js", () => ({
  TaskList: ({ onSelectTask }: { onSelectTask: (id: string) => void }) => (
    <>
      <h2>Task list</h2>
      <button type="button" onClick={() => onSelectTask("task-b")}>
        Open list task
      </button>
    </>
  ),
}));
vi.mock("./views/HabitDetail.js", () => ({
  HabitDetail: ({ habitId, onBack }: { habitId: string; onBack: () => void }) => (
    <>
      <h2>Habit detail: {habitId}</h2>
      <button type="button" onClick={onBack}>
        Back from habit
      </button>
    </>
  ),
}));
vi.mock("./views/HabitList.js", () => ({
  HabitList: ({ onSelectHabit }: { onSelectHabit: (id: string) => void }) => (
    <>
      <h2>Habit list</h2>
      <button type="button" onClick={() => onSelectHabit("habit-b")}>
        Open list habit
      </button>
    </>
  ),
}));
vi.mock("./views/CreateHabitDialog.js", () => ({ CreateHabitDialog: () => null }));
vi.mock("./views/JournalView.js", () => ({ JournalView: () => null }));
vi.mock("./views/LabelsView.js", () => ({ LabelsView: () => null }));
vi.mock("./views/RecurringView.js", () => ({ RecurringView: () => null }));
vi.mock("./views/SettingsView.js", () => ({ SettingsView: () => null }));
vi.mock("./components/StatusBar.js", () => ({ StatusBar: () => null }));
vi.mock("./components/ToastContainer.js", () => ({
  ToastContainer: () => null,
  showToast: vi.fn(),
}));
vi.mock("./hooks/useTheme.js", () => ({
  useTheme: () => ({ preference: "system", setPreference: vi.fn() }),
}));
vi.mock("./hooks/useSidebar.js", () => ({
  useSidebar: () => ({ mode: "expanded", cssWidth: 240, toggleHidden: vi.fn() }),
}));

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(window, "todu", {
    configurable: true,
    value: {
      on: vi.fn(() => vi.fn()),
      agent: {
        onModelChanged: vi.fn(() => vi.fn()),
        modelLabel: vi.fn().mockResolvedValue("Test planning model"),
      },
      project: { list: vi.fn().mockResolvedValue({ ok: true, value: [] }) },
      planning: {
        generateQuarterReview: vi.fn().mockResolvedValue({
          markdown: "The review is grounded in the saved quarter.",
          promptVersion: "quarterly-review-v1",
          modelId: "test-model",
          generatedAt: "2026-12-22T12:00:00.000Z",
        }),
        goalChat: vi.fn().mockResolvedValue({ reply: "Try recording one complete demo." }),
        abortGoalChat: vi.fn().mockResolvedValue(undefined),
        getQuarter: vi.fn().mockResolvedValue({ ok: true, value: null }),
        getQuarterReview: vi.fn().mockResolvedValue({ ok: true, value: null }),
        saveQuarterReview: vi.fn().mockResolvedValue({ ok: true, value: null }),
        saveQuarter: vi.fn().mockResolvedValue({ ok: true, value: null }),
      },
    },
  });
});

afterEach(() => {
  cleanup();
  queryClient.clear();
});

describe("Project Focus navigation", () => {
  it("opens the chosen project detail, supports Back, and consumes the request", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Focus A" }));
    expect(screen.getByRole("heading", { name: "Project detail: project-a" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Back to project list" }));
    expect(screen.getByRole("button", { name: "Focus A" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    fireEvent.click(screen.getByRole("button", { name: "Projects" }));
    expect(screen.getByRole("heading", { name: "Project list" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    fireEvent.click(screen.getByRole("button", { name: "Focus B" }));
    expect(screen.getByRole("heading", { name: "Project detail: project-b" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    fireEvent.click(screen.getByRole("button", { name: "Focus B" }));
    expect(screen.getByRole("heading", { name: "Project detail: project-b" })).toBeTruthy();
  });
});

it("returns a Overview habit to Overview and a list habit to the habits list", () => {
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Open home habit" }));
  expect(screen.getByRole("heading", { name: "Habit detail: habit-a" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Back from habit" }));
  expect(screen.getByRole("button", { name: "Open home habit" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Habits" }));
  expect(screen.getByRole("heading", { name: "Habit list" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Open list habit" }));
  fireEvent.click(screen.getByRole("button", { name: "Back from habit" }));
  expect(screen.getByRole("heading", { name: "Habit list" })).toBeTruthy();
});

it("returns projects opened from the projects list to that list", () => {
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Projects" }));
  fireEvent.click(screen.getByRole("button", { name: "Open list project" }));
  fireEvent.click(screen.getByRole("button", { name: "Back to project list" }));
  expect(screen.getByRole("heading", { name: "Project list" })).toBeTruthy();
});

it("returns a Overview task to Overview and a list task to the task list", () => {
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Open home task" }));
  expect(screen.getByRole("heading", { name: "Task detail: task-a" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Back from task" }));
  expect(screen.getByRole("button", { name: "Open home task" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Tasks" }));
  expect(screen.getByRole("heading", { name: "Task list" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Open list task" }));
  fireEvent.click(screen.getByRole("button", { name: "Back from task" }));
  expect(screen.getByRole("heading", { name: "Task list" })).toBeTruthy();
});

describe("Planning navigation", () => {
  it("opens the previous week’s generated review before saving a new weekly plan", async () => {
    const generateWeekReview = vi.fn().mockResolvedValue({
      overview: "Compared with last week’s recorded plan.",
      journal: "A quiet week.",
      categories: [{ id: "music", name: "Music", rating: "On track", summary: "Practice logged." }],
      projects: [],
      modelId: "test",
      generatedAt: "2026-12-20T15:00:00Z",
    });
    const saveWeekPlan = vi.fn().mockResolvedValue({ ok: true, value: null });
    Object.assign(window.todu.planning, {
      getWeekPlan: vi.fn().mockResolvedValue({ ok: true, value: null }),
      getWeekReview: vi.fn().mockResolvedValue({ ok: true, value: null }),
      generateWeekReview,
      saveWeekPlan,
    });
    const today = new Date();
    const date = (offset: number) =>
      new Date(
        Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay() + offset),
      )
        .toISOString()
        .slice(0, 10);
    let task = {
      id: "task-triage",
      status: "active" as const,
      title: "Send report",
      scheduledDate: date(1),
      dueDate: date(2),
    };
    const update = vi.fn(async (_id, input) => {
      task = { ...task, scheduledDate: input.scheduledDate ?? "" };
      return { ok: true, value: task };
    });
    const list = vi.fn(async ({ status }: TaskFilter = {}) => {
      const tasks = [
        task,
        { id: "started", title: "Draft slides", status: "inprogress", scheduledDate: date(-1) },
        { id: "waiting", title: "Await feedback", status: "waiting", scheduledDate: date(3) },
        { ...task, id: "done", title: "Old workout", status: "done", scheduledDate: date(-1) },
        { ...task, id: "canceled", title: "Canceled meeting", status: "canceled" },
      ] satisfies { id: string; title: string; status: TaskStatus; scheduledDate: string }[];
      const allowed = Array.isArray(status) ? status : [status];
      return { ok: true, value: tasks.filter((t) => !status || allowed.includes(t.status)) };
    });
    Object.assign(window.todu, { task: { list, update } });
    vi.mocked(window.todu.project.list).mockResolvedValue({
      ok: true,
      value: [
        {
          id: "weekly-project",
          name: "Weekly Project",
          status: "active",
          priority: "high",
          authorizedAssigneeActorIds: [],
          createdAt: "2026-12-20T15:00:00Z",
          updatedAt: "2026-12-20T15:00:00Z",
        },
        {
          id: "second-project",
          name: "Second Project",
          status: "active",
          priority: "high",
          authorizedAssigneeActorIds: [],
          createdAt: "2026-12-20T15:00:00Z",
          updatedAt: "2026-12-20T15:00:00Z",
        },
      ],
    });
    const view = render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Plan" }));
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start planning" }));
    expect(await screen.findByText("Compared with last week’s recorded plan.")).toBeTruthy();
    expect(screen.getByText("On track")).toBeTruthy();
    expect(screen.queryByText("What went well")).toBeNull();
    expect(screen.queryByRole("button", { name: "Back to week" })).toBeNull();
    expect(screen.getByRole("button", { name: "Previous week" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Next week" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continue planning" }));
    expect(screen.getByRole("heading", { name: "Scheduled, due, and overdue" })).toBeTruthy();
    expect(screen.queryByText("Quarterly goals, for reference")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Minimum Successful Week" })).toBeNull();
    const deadlines = screen.getByRole("region", { name: "Due and overdue" });
    const scheduled = screen.getByRole("region", { name: "Scheduled work" });
    expect(
      await within(deadlines).findByText(new RegExp(`(?:Due|Overdue since) ${date(2)}`)),
    ).toBeTruthy();
    expect(within(deadlines).getAllByRole("listitem")).toHaveLength(1);
    expect(within(scheduled).getAllByRole("listitem")).toHaveLength(3);
    expect(within(scheduled).getByText(/Draft slides · Carryover from/)).toBeTruthy();
    expect(within(scheduled).getByText(/Await feedback · Scheduled/)).toBeTruthy();
    expect(update).not.toHaveBeenCalled();
    expect(within(deadlines).queryByRole("button")).toBeNull();
    expect(within(deadlines).queryByLabelText(/schedule date/i)).toBeNull();
    fireEvent.click(
      await within(scheduled).findByRole("button", { name: "Unschedule Send report" }),
    );
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith("task-triage", { scheduledDate: null }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Unschedule Send report" })).toBeNull(),
    );
    expect(
      within(deadlines).getByText(new RegExp(`(?:Due|Overdue since) ${date(2)}`)),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next", exact: true }));
    expect(await screen.findByRole("searchbox", { name: "Search projects" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Add Weekly Project" }));
    vi.mocked(window.todu.planning.getQuarter).mockResolvedValueOnce({
      ok: true,
      value: {
        focusProjects: [{ id: "second-project", name: "Second Project" }],
        goals: [
          { id: "second-project", name: "Second Project", outcome: "Publish notes", success: "" },
        ],
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Next", exact: true }));
    const recommended = await screen.findByRole("button", {
      name: "Add Second Project to this week",
    });
    expect(screen.getByRole("heading", { name: "Choose Focus Projects" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Remove Second Project" })).toBeNull();
    fireEvent.click(recommended);
    expect(screen.getByText("1 of 10")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continue planning" }));
    expect(screen.getByRole("group", { name: "This week for Weekly Project" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back", exact: true }));
    expect(screen.getByRole("button", { name: "Remove Weekly Project" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next", exact: true }));
    expect(screen.queryByRole("heading", { name: /^Choose tasks/ })).toBeNull();
    await screen.findByRole("heading", { name: "Planning Assistant" });
    expect(screen.getByText("2 of 10")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "This week for Second Project" })).toBeNull();
    vi.mocked(window.todu.planning.goalChat).mockResolvedValueOnce({
      reply: "Start with one deliverable.",
      goal: "Publish the test page.",
    });
    fireEvent.click(screen.getByRole("button", { name: "Suggest an outcome" }));
    await waitFor(() =>
      expect(window.todu.planning.goalChat).toHaveBeenCalledWith(
        expect.objectContaining({
          mode: "weekly-minimum",
          activeProject: expect.objectContaining({ name: "Weekly Project" }),
          draft: "",
        }),
        expect.any(String),
      ),
    );
    const suggestion = await screen.findByRole("button", { name: "Use suggestion" });
    const editorBeforeApply = screen.getByRole("group", { name: "This week for Weekly Project" });
    expect(within(editorBeforeApply).queryByText("Publish the test page.")).toBeNull();
    fireEvent.click(suggestion);
    expect(await within(editorBeforeApply).findByText("Publish the test page.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next", exact: true }));
    expect(screen.getByRole("group", { name: "This week for Second Project" })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "This week for Weekly Project" })).toBeNull();
    expect(screen.getByText("3 of 10")).toBeTruthy();
    vi.mocked(window.todu.planning.getQuarter).mockResolvedValueOnce({
      ok: true,
      value: {
        focusProjects: [],
        goals: [{ id: "music", name: "Music", outcome: "Record a new song.", success: "" }],
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Next", exact: true }));
    expect(await screen.findByText("Record a new song.")).toBeTruthy();
    expect(screen.getByText("Practice logged.")).toBeTruthy();
    vi.mocked(window.todu.planning.goalChat).mockResolvedValueOnce({
      reply: "Keep it simple.",
      goal: "Set aside time for practice.",
    });
    fireEvent.click(screen.getByRole("button", { name: "Suggest an intention" }));
    fireEvent.click(await screen.findByRole("button", { name: "Use suggestion" }));
    expect(window.todu.planning.goalChat).toHaveBeenLastCalledWith(
      expect.objectContaining({
        activeCategory: {
          name: "Music",
          quarterlyGoal: "Record a new song.",
          lastWeek: "Practice logged.",
        },
        draft: "",
      }),
      expect.any(String),
    );
    const categoryIntents = [{ name: "Music", intent: "Set aside time for practice." }];
    for (const name of ["Music", "Family", "Work", "Education", "Health", "Finance"]) {
      expect(screen.getByRole("heading", { name: `Life Categories · ${name}` })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
    }
    expect(screen.getByRole("heading", { name: "Minimum Successful Week" })).toBeTruthy();
    const editor = screen
      .getByRole("group", { name: "Minimum Successful Week" })
      .querySelector('[contenteditable="true"]') as HTMLElement;
    expect(editor).toBeTruthy();
    await act(async () => {
      editor.innerHTML = "<p>Send the report.</p>";
      fireEvent.input(editor);
    });
    fireEvent.click(screen.getByRole("button", { name: "Previous week" }));
    await screen.findByRole("heading", { name: "Week plan" });
    fireEvent.click(screen.getByRole("button", { name: "Next week" }));
    expect(await screen.findByText("Send the report.")).toBeTruthy();
    view.unmount();
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Plan" }));
    expect(await screen.findByText("Send the report.")).toBeTruthy();
    expect(screen.getByText("10 of 10")).toBeTruthy();
    expect(generateWeekReview).toHaveBeenCalledOnce();
    expect(await screen.findByRole("heading", { name: "Planning Assistant" })).toBeTruthy();
    vi.mocked(window.todu.planning.goalChat).mockResolvedValueOnce({
      reply: "Keep it tight.",
      goal: "Send the report before the deadline.",
    });
    const commitments = [
      expect.objectContaining({ title: "Send report", dueDate: date(2) }),
      expect.objectContaining({ title: "Draft slides", scheduledDate: date(-1) }),
      expect.objectContaining({ title: "Await feedback", scheduledDate: date(3) }),
    ];
    fireEvent.click(screen.getByRole("button", { name: "Suggest a minimum" }));
    await waitFor(() =>
      expect(window.todu.planning.goalChat).toHaveBeenCalledWith(
        expect.objectContaining({
          mode: "weekly-minimum",
          draft: "Send the report.",
          categoryIntents,
          focusProjects: ["Weekly Project", "Second Project"],
          projectIntents: [{ name: "Weekly Project", intent: "Publish the test page." }],
          commitments,
        }),
        expect.any(String),
      ),
    );
    expect(screen.getByText("Send the report.")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Use suggestion" }));

    const goals = [
      {
        id: "weekly-project",
        name: "Weekly Project",
        outcome: "Ship the demo",
        success: "A published demo",
      },
    ];
    vi.mocked(window.todu.planning.getQuarter).mockResolvedValueOnce({
      ok: true,
      value: { focusProjects: [], goals },
    });
    vi.mocked(window.todu.planning.goalChat).mockResolvedValueOnce({
      reply: "The demo page supports shipping the demo. Consider a short feedback session.",
      adjustments: [
        { target: "weekly-project", text: "Ask someone to test the page on a phone." },
        { target: "category:music", text: "Keep Saturday free for practice." },
      ],
    });
    expect(saveWeekPlan).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Finish week plan" }));
    expect(
      await screen.findByText(
        "The demo page supports shipping the demo. Consider a short feedback session.",
      ),
    ).toBeTruthy();
    expect(window.todu.planning.goalChat).toHaveBeenLastCalledWith(
      expect.objectContaining({
        alignment: expect.objectContaining({
          quarter: expect.stringMatching(/^\d{4}-Q[1-4]$/),
          targets: expect.arrayContaining([{ id: "category:music", name: "Music" }]),
          goals,
        }),
        draft: "Send the report before the deadline.",
        categoryIntents,
        commitments,
        projectIntents: [{ name: "Weekly Project", intent: "Publish the test page." }],
      }),
      expect.any(String),
    );
    expect(saveWeekPlan).not.toHaveBeenCalled();
    expect(screen.getByRole("group", { name: "Minimum Successful Week" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Quarterly goal check" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Refresh suggestions" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Retry check" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Revise plan" }));
    expect(
      screen
        .getByRole("group", { name: "Minimum Successful Week" })
        .contains(document.activeElement),
    ).toBe(true);
    expect(screen.getByRole("region", { name: "Quarterly goal check" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save without changes" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add to Music" }));
    fireEvent.click(screen.getByRole("button", { name: "Add to Weekly Project" }));
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Added to Weekly Project" }).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Save updated plan" }));
    expect(await screen.findByRole("heading", { name: "Week plan" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Agent", exact: true })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Planning Assistant" })).toBeNull();
    await waitFor(() => expect(saveWeekPlan).toHaveBeenCalledOnce());
    expect(saveWeekPlan.mock.calls[0][1].focusProjects).toEqual([
      {
        id: "weekly-project",
        name: "Weekly Project",
        intent: "Publish the test page.\n\nAsk someone to test the page on a phone.",
      },
      { id: "second-project", name: "Second Project" },
    ]);
    expect(saveWeekPlan.mock.calls[0][1].lifeCategories[0]).toEqual({
      id: "music",
      name: "Music",
      intent: "Set aside time for practice.\n\nKeep Saturday free for practice.",
    });
    expect(saveWeekPlan.mock.calls[0][1].taskIds).toEqual([]);
    expect(saveWeekPlan.mock.calls[0][1].minimum).toBe("Send the report before the deadline.");
    expect(update).toHaveBeenCalledTimes(1);
    const oldWeek = Date.parse(generateWeekReview.mock.calls[0][0]);
    const newWeek = Date.parse(saveWeekPlan.mock.calls[0][0]);
    expect(newWeek - oldWeek).toBe(7 * 86_400_000);
  });

  it("keeps the prior review until explicit regeneration succeeds and exposes project links", async () => {
    const previous = {
      overview: "Saved perspective.",
      journal: "A good day.",
      projects: [],
      categories: [
        { id: "time", name: "My time", rating: "No quarterly goal set", summary: "Time together." },
      ],
    };
    const generateWeekReview = vi
      .fn()
      .mockRejectedValueOnce(new Error("Model unavailable"))
      .mockResolvedValueOnce({
        ...previous,
        overview: "A fresh perspective.",
        lookingAhead: "Schedule a call.",
        projects: [
          {
            id: "side",
            name: "Side project",
            taskCount: 1,
            taskIds: ["demo"],
            summary: "Tested a demo.",
          },
        ],
      });
    Object.assign(window.todu.planning, {
      getWeekPlan: vi.fn().mockResolvedValue({ ok: true, value: null }),
      getWeekReview: vi.fn().mockResolvedValue({ ok: true, value: previous }),
      generateWeekReview,
    });
    Object.assign(window.todu, {
      task: { list: vi.fn().mockResolvedValue({ ok: true, value: [] }) },
    });
    render(<App />);
    const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    click("Plan");
    fireEvent.click(await screen.findByRole("button", { name: "Previous week" }));
    const tabs = await screen.findByRole("group", { name: "Week view" });
    fireEvent.click(within(tabs).getByRole("button", { name: "Review" }));
    expect(await screen.findByText("Saved perspective.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Life Categories" })).toBeTruthy();
    expect(screen.getByText("Time together.")).toBeTruthy();
    expect(screen.queryByText("No quarterly goal set")).toBeNull();
    click("Regenerate review");
    click("Cancel");
    expect(generateWeekReview).not.toHaveBeenCalled();
    click("Regenerate review");
    click("Regenerate");
    expect(await screen.findByText("Model unavailable")).toBeTruthy();
    expect(screen.getByText("Saved perspective.")).toBeTruthy();
    click("Regenerate review");
    click("Regenerate");
    expect(await screen.findByText("A fresh perspective.")).toBeTruthy();
    expect(screen.getByText("Schedule a call.")).toBeTruthy();
    expect(screen.queryByText("Focus Alignment")).toBeNull();
    expect(
      screen.getByRole("button", { name: "View 1 review tasks for Side project" }),
    ).toBeTruthy();
    expect(generateWeekReview).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.any(Array),
      true,
    );
    click("Side project");
    expect(await screen.findByText("Project detail: side")).toBeTruthy();
  });

  it("walks through configured categories without projects or goals and reopens the intentions", async () => {
    const categories = [
      { id: "rest", name: "Rest" },
      { id: "friends", name: "Community" },
    ];
    localStorage.setItem("todu:quarter-workflow:v1:categories", JSON.stringify(categories));
    const saveWeekPlan = vi.fn().mockResolvedValue({ ok: true, value: null });
    const getWeekPlan = vi.fn().mockResolvedValue({ ok: true, value: null });
    Object.assign(window.todu.planning, {
      getWeekPlan,
      getWeekReview: vi.fn().mockResolvedValue({ ok: true, value: null }),
      generateWeekReview: vi.fn().mockRejectedValue(new Error("Review unavailable")),
      saveWeekPlan,
    });
    Object.assign(window.todu, {
      task: { list: vi.fn().mockResolvedValue({ ok: true, value: [] }) },
    });
    const open = () => {
      const view = render(<App />);
      fireEvent.click(screen.getByRole("button", { name: "Plan" }));
      return view;
    };
    const click = async (name: string) =>
      fireEvent.click(await screen.findByRole("button", { name }));
    let view = open();
    await click("Today");
    await click("Start planning");
    await click("Plan without the review");
    await click("Next");
    await click("Next");
    const rest = await screen.findByRole("group", { name: "This week for Rest" });
    const editor = rest.querySelector('[contenteditable="true"]') as HTMLElement;
    await act(async () => {
      editor.innerHTML = "<p>Keep Sunday free.</p>";
      fireEvent.input(editor);
    });
    await click("Next");
    expect(screen.getByText("Life Categories · Community")).toBeTruthy();
    view.unmount();
    view = open();
    expect(await screen.findByText("Life Categories · Community")).toBeTruthy();
    await click("Back");
    expect(await screen.findByText("Keep Sunday free.")).toBeTruthy();
    await click("Next");
    await click("Next");
    await click("Finish week plan");
    expect(await screen.findByText(/There are no saved goals/)).toBeTruthy();
    expect(window.todu.planning.goalChat).not.toHaveBeenCalled();
    expect(saveWeekPlan).not.toHaveBeenCalled();
    await click("Save week plan");
    expect(await screen.findByRole("heading", { name: "Life Categories" })).toBeTruthy();
    const saved = saveWeekPlan.mock.calls[0][1];
    expect(saved.lifeCategories).toEqual([
      { ...categories[0], intent: "Keep Sunday free." },
      { ...categories[1], intent: "" },
    ]);
    view.unmount();
    getWeekPlan.mockResolvedValue({ ok: true, value: saved });
    open();
    expect(await screen.findByText("Keep Sunday free.")).toBeTruthy();
    await click("Edit week plan");
    await click("Next");
    await click("Next");
    expect(await screen.findByText("Keep Sunday free.")).toBeTruthy();
  });

  it("can correct a long intention even if its category is removed before saving", async () => {
    const week = "2098-12-28";
    const rest = { id: "rest", name: "Rest" };
    const music = { id: "music", name: "Music" };
    const long = "x".repeat(8001);
    localStorage.setItem("todu:week-workspace:v1:selection", JSON.stringify(week));
    localStorage.setItem("todu:quarter-workflow:v1:categories", JSON.stringify([rest, music]));
    localStorage.setItem(
      `todu:week-workspace:v1:${week}`,
      JSON.stringify({
        page: "edit",
        step: 2,
        projectPages: true,
        categoryCount: 2,
        draft: {
          minimum: "Read.",
          focusProjects: [],
          taskIds: [],
          lifeCategories: [
            { ...rest, intent: long },
            { ...music, intent: "" },
          ],
        },
      }),
    );
    const saveWeekPlan = vi.fn().mockResolvedValue({ ok: true, value: null });
    Object.assign(window.todu.planning, {
      getWeekPlan: vi.fn().mockResolvedValue({ ok: true, value: null }),
      getWeekReview: vi.fn().mockResolvedValue({ ok: true, value: null }),
      saveWeekPlan,
    });
    Object.assign(window.todu, {
      task: { list: vi.fn().mockResolvedValue({ ok: true, value: [] }) },
    });
    const open = () => {
      const view = render(<App />);
      fireEvent.click(screen.getByRole("button", { name: "Plan" }));
      return view;
    };
    const first = open();
    expect(await screen.findByText(/Shorten this intention/)).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Next" }).disabled).toBe(true);
    first.unmount();
    localStorage.setItem("todu:quarter-workflow:v1:categories", JSON.stringify([music]));
    open();
    expect(await screen.findByText("Life Categories · Music")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    const finish = screen.getByRole<HTMLButtonElement>("button", { name: "Finish week plan" });
    expect(finish.disabled).toBe(true);
    const retained = screen.getByRole("group", { name: "Retained intention for Rest" });
    const editor = retained.querySelector<HTMLElement>('[contenteditable="true"]')!;
    expect(editor.textContent).toBe(long);
    await act(async () => {
      editor.innerHTML = "<p>Rest on Sunday.</p>";
      fireEvent.input(editor);
    });
    expect(finish.disabled).toBe(false);
    fireEvent.click(finish);
    // The save button appears before the asynchronous quarterly goal check finishes.
    const save = await screen.findByRole<HTMLButtonElement>("button", { name: "Save week plan" });
    await waitFor(() => expect(save.disabled).toBe(false));
    fireEvent.click(save);
    await waitFor(() => expect(saveWeekPlan).toHaveBeenCalledOnce());
    expect(saveWeekPlan.mock.calls[0][1].lifeCategories).toEqual([
      { ...music, intent: "" },
      { ...rest, intent: "Rest on Sunday." },
    ]);
  });

  it("resumes a pre-category quarterly check at the first category without losing the draft", async () => {
    const week = "2098-12-28";
    const draft = {
      minimum: "Keep the budget ready.",
      focusProjects: [{ id: "p", name: "Budget", intent: "Verify balances." }],
      taskIds: ["old"],
    };
    localStorage.setItem("todu:week-workspace:v1:selection", JSON.stringify(week));
    localStorage.setItem(
      "todu:quarter-workflow:v1:categories",
      JSON.stringify([{ id: "rest", name: "Rest" }]),
    );
    localStorage.setItem(
      `todu:week-workspace:v1:${week}`,
      JSON.stringify({
        page: "alignment",
        step: 3,
        draft,
        projectPages: true,
        alignment: { markdown: "Old comparison" },
      }),
    );
    const saveWeekPlan = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        error: { type: "storage", message: "Update the daemon." },
      })
      .mockResolvedValue({ ok: true, value: null });
    Object.assign(window.todu.planning, {
      getWeekPlan: vi.fn().mockResolvedValue({ ok: true, value: null }),
      getWeekReview: vi.fn().mockResolvedValue({ ok: true, value: null }),
      saveWeekPlan,
    });
    Object.assign(window.todu, {
      task: { list: vi.fn().mockResolvedValue({ ok: true, value: [] }) },
    });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Plan" }));
    expect(await screen.findByText("Life Categories · Rest")).toBeTruthy();
    expect(screen.queryByText("Old comparison")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText(draft.minimum)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Finish week plan" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save week plan" }));
    expect(await screen.findByText("Update the daemon.")).toBeTruthy();
    expect(screen.getByText(draft.minimum)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save week plan" }));
    expect(await screen.findByText("Verify balances.")).toBeTruthy();
    expect(saveWeekPlan).toHaveBeenLastCalledWith(week, {
      ...draft,
      lifeCategories: [{ id: "rest", name: "Rest", intent: "" }],
    });
  });

  it("lets an edit return to the saved week plan and resume its draft after reopening", async () => {
    const saveWeekPlan = vi.fn();
    Object.assign(window.todu.planning, {
      getWeekPlan: vi.fn().mockResolvedValue({
        ok: true,
        value: {
          minimum: "A saved minimum",
          focusProjects: [{ id: "existing", name: "Existing Focus" }],
          taskIds: [],
        },
      }),
      getWeekReview: vi.fn().mockResolvedValue({ ok: true, value: null }),
      saveWeekPlan,
    });
    Object.assign(window.todu, {
      task: { list: vi.fn().mockResolvedValue({ ok: true, value: [] }) },
    });
    const app = render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Plan" }));
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit week plan" }));
    fireEvent.click(screen.getByRole("button", { name: "Next", exact: true }));
    fireEvent.click(screen.getByRole("button", { name: "Remove Existing Focus" }));
    fireEvent.click(screen.getByRole("button", { name: "Back to week plan" }));
    expect(screen.getByRole("heading", { name: "Week plan" })).toBeTruthy();
    expect(screen.getByText("Existing Focus")).toBeTruthy();
    expect(saveWeekPlan).not.toHaveBeenCalled();
    app.unmount();

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Plan" }));
    fireEvent.click(await screen.findByRole("button", { name: "Resume editing" }));
    expect(screen.getByRole("heading", { name: "Choose Focus Projects" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Remove Existing Focus" })).toBeNull();
    expect(saveWeekPlan).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    "only shows saved material for a past week (review saved: %s)",
    async (hasReview) => {
      const generateWeekReview = vi.fn();
      Object.assign(window.todu.planning, {
        getWeekPlan: vi.fn().mockResolvedValue({
          ok: true,
          value: { minimum: "Last week’s saved plan", focusProjects: [], taskIds: [] },
        }),
        getWeekReview: vi.fn().mockResolvedValue({
          ok: true,
          value: hasReview
            ? { overview: "Last week’s saved review", journal: "", categories: [], projects: [] }
            : null,
        }),
        generateWeekReview,
      });
      Object.assign(window.todu, {
        task: { list: vi.fn().mockResolvedValue({ ok: true, value: [] }) },
      });
      render(<App />);
      fireEvent.click(screen.getByRole("button", { name: "Plan" }));
      fireEvent.click(screen.getByRole("button", { name: "Previous week" }));
      await screen.findByText("Last week’s saved plan");
      for (const name of ["Start planning", "Edit week plan", "Review this week"]) {
        expect(screen.queryByRole("button", { name })).toBeNull();
      }
      if (hasReview) {
        const tabs = screen.getByRole("group", { name: "Week view" });
        expect(within(tabs).getByRole("button", { name: "Plan", pressed: true })).toBeTruthy();
        fireEvent.click(within(tabs).getByRole("button", { name: "Review" }));
        expect(within(tabs).getByRole("button", { name: "Review", pressed: true })).toBeTruthy();
        expect(screen.getByText("Last week’s saved review")).toBeTruthy();
        expect(screen.queryByText("Last week’s saved plan")).toBeNull();
        fireEvent.click(within(tabs).getByRole("button", { name: "Plan" }));
        expect(screen.getByText("Last week’s saved plan")).toBeTruthy();
      } else {
        expect(screen.queryByRole("group", { name: "Week view" })).toBeNull();
      }
      expect(generateWeekReview).not.toHaveBeenCalled();
    },
  );

  it("always opens Plan without a separate Review entry or a plugin", () => {
    render(<App />);
    expect(screen.queryByRole("button", { name: "Review" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Plan" }));
    expect(screen.getByRole("heading", { name: "Plan" })).toBeTruthy();
    const cadence = screen.getByRole("group", { name: "Plan cadence" });
    expect(
      within(cadence)
        .getAllByRole("button")
        .map((tab) => tab.textContent),
    ).toEqual(["Week", "Quarter"]);
  });

  it("reopens a saved quarter and keeps a different quarter empty", async () => {
    const input = {
      focusProjects: [{ id: "demo", name: "Demo Project" }],
      goals: [
        {
          id: "demo",
          name: "Demo Project",
          outcome: "**Ship a draft**\n\n- Check the mobile layout",
          success: "Two readers respond",
        },
      ],
    };
    vi.mocked(window.todu.planning.getQuarter).mockResolvedValueOnce({ ok: true, value: input });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Plan" }));
    fireEvent.click(screen.getByRole("button", { name: "Quarter", exact: true }));
    expect(await screen.findByRole("heading", { name: "Quarter plan", exact: true })).toBeTruthy();
    expect(screen.getByText("Ship a draft").tagName).toBe("STRONG");
    expect(screen.getByText("Check the mobile layout").closest("li")).toBeTruthy();
    expect(screen.getByText("Two readers respond")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next quarter" }));
    expect(
      await screen.findByRole("heading", { name: "No quarter plan yet", exact: true }),
    ).toBeTruthy();
    expect(screen.queryByText("Ship a draft")).toBeNull();
  });
  it("keeps the previous quarter’s review off the saved plan", async () => {
    const input = { focusProjects: [], goals: [] };
    const review = {
      impression: "**Quarter reflection**",
      sections: [
        {
          id: "music",
          name: "Music",
          wentWell: "Finished a rough take.",
          couldImprove: "Set aside a shorter practice slot.",
        },
      ],
    };
    vi.mocked(window.todu.planning.getQuarter).mockResolvedValueOnce({ ok: true, value: input });
    vi.mocked(window.todu.planning.getQuarterReview)
      .mockResolvedValueOnce({ ok: true, value: null })
      .mockResolvedValueOnce({ ok: true, value: review });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Plan" }));
    fireEvent.click(screen.getByRole("button", { name: "Quarter", exact: true }));
    expect(await screen.findByRole("heading", { name: "Quarter plan", exact: true })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^View .* review$/ })).toBeNull();
    expect(screen.queryByText("Quarter reflection")).toBeNull();
  });

  it("switches between a quarter’s plan and review without showing both", async () => {
    vi.mocked(window.todu.planning.getQuarter).mockResolvedValueOnce({
      ok: true,
      value: { focusProjects: [], goals: [] },
    });
    vi.mocked(window.todu.planning.getQuarterReview).mockResolvedValueOnce({
      ok: true,
      value: {
        impression: "Own quarter impression",
        sections: [
          {
            id: "music",
            name: "Music",
            wentWell: "Recorded a rough take.",
            couldImprove: "Keep practice slots short.",
          },
        ],
      },
    });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Plan" }));
    fireEvent.click(screen.getByRole("button", { name: "Quarter", exact: true }));
    expect(await screen.findByRole("heading", { name: "Quarter plan", exact: true })).toBeTruthy();
    expect(screen.queryByText("Own quarter impression")).toBeNull();
    const switcher = within(screen.getByRole("group", { name: "Quarter view" }));
    fireEvent.click(switcher.getByRole("button", { name: "Review" }));
    expect(screen.getByText("Own quarter impression")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Focus Projects" })).toBeNull();
    const sections = within(screen.getByRole("group", { name: "Quarter review sections" }));
    expect(sections.getByRole("button", { name: "Summary", pressed: true })).toBeTruthy();
    expect(screen.queryByText("Recorded a rough take.")).toBeNull();
    fireEvent.click(sections.getByRole("button", { name: "What went well" }));
    expect(screen.getByText("Recorded a rough take.")).toBeTruthy();
    expect(screen.queryByText("Own quarter impression")).toBeNull();
    expect(screen.queryByText("Keep practice slots short.")).toBeNull();
    fireEvent.click(sections.getByRole("button", { name: "What could improve" }));
    expect(screen.getByText("Keep practice slots short.")).toBeTruthy();
    expect(screen.queryByText("Recorded a rough take.")).toBeNull();
    fireEvent.click(switcher.getByRole("button", { name: "Plan" }));
    expect(screen.getByRole("heading", { name: "Focus Projects" })).toBeTruthy();
    expect(screen.queryByText("Own quarter impression")).toBeNull();
  });

  it.each([
    { ended: false, review: "complete", locked: false },
    { ended: true, review: "none", locked: false },
    { ended: true, review: "draft", locked: false },
    { ended: true, review: "complete", locked: true },
  ])(
    "locks only an ended quarter with a finished review ($ended, $review)",
    async ({ ended, review, locked }) => {
      vi.mocked(window.todu.planning.getQuarter).mockResolvedValue({
        ok: true,
        value: { focusProjects: [], goals: [] },
      });
      vi.mocked(window.todu.planning.getQuarterReview).mockResolvedValue({
        ok: true,
        value:
          review === "none"
            ? null
            : {
                impression: "Saved reflections",
                sections: [],
                ...(review === "complete"
                  ? {
                      analysis: {
                        markdown: "Finished review",
                        promptVersion: "test-v1",
                        modelId: "test",
                        generatedAt: "2026-12-22T12:00:00Z",
                      },
                    }
                  : {}),
              },
      });
      render(<App />);
      fireEvent.click(screen.getByRole("button", { name: "Plan" }));
      fireEvent.click(screen.getByRole("button", { name: "Quarter", exact: true }));
      fireEvent.click(screen.getByRole("button", { name: "Today" }));
      if (ended) fireEvent.click(screen.getByRole("button", { name: "Previous quarter" }));
      await screen.findByRole("heading", { name: "Quarter plan", exact: true });
      expect(Boolean(screen.queryByRole("button", { name: "Edit Focus Projects" }))).toBe(!locked);
      expect(Boolean(screen.queryByRole("button", { name: "Edit goals" }))).toBe(!locked);
      expect(Boolean(screen.queryByText(/This plan is read-only/))).toBe(locked);
      if (review === "draft") {
        fireEvent.click(screen.getByRole("button", { name: /^Resume Q[1-4] review$/ }));
        expect(screen.getByRole("button", { name: "Save review" })).toBeTruthy();
      }
    },
  );

  it("restores the exact review step after reopening Plan", async () => {
    const setup = () => {
      const view = render(<App />);
      fireEvent.click(screen.getByRole("button", { name: "Plan" }));
      return view;
    };
    let view = setup();
    fireEvent.click(screen.getByRole("button", { name: "Quarter", exact: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Start planning" }));
    fireEvent.click(screen.getByRole("button", { name: "Next", exact: true }));
    fireEvent.click(screen.getByRole("button", { name: "Start What went well" }));
    fireEvent.click(screen.getByRole("button", { name: "Next", exact: true }));
    expect(screen.getByText(/2\s+of\s+6/)).toBeTruthy();
    view.unmount();
    view = setup();
    expect(await screen.findByText(/2\s+of\s+6/)).toBeTruthy();
    expect(window.todu.planning.generateQuarterReview).not.toHaveBeenCalled();
    view.unmount();
  });

  it("resumes at Continue when prior-quarter reflections already exist", async () => {
    vi.mocked(window.todu.planning.getQuarterReview)
      .mockResolvedValueOnce({ ok: true, value: null })
      .mockResolvedValueOnce({
        ok: true,
        value: {
          impression: "Existing quarter impression",
          sections: [
            {
              id: "music",
              name: "Music",
              wentWell: "Recorded a song",
              couldImprove: "Practice more often",
            },
          ],
        },
      });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Plan" }));
    fireEvent.click(screen.getByRole("button", { name: "Quarter", exact: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Resume review" }));
    expect(screen.queryByRole("heading", { name: "Overall impression" })).toBeNull();
    expect(screen.getByRole("button", { name: "Revisit what went well" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Revisit what could improve" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continue", exact: true })).toBeTruthy();
    expect(window.todu.planning.saveQuarterReview).not.toHaveBeenCalled();
  });
  it("saves the lookback under the previous quarter, using that period’s focus projects", async () => {
    vi.mocked(window.todu.planning.getQuarter)
      .mockResolvedValueOnce({ ok: true, value: null })
      .mockResolvedValueOnce({
        ok: true,
        value: { focusProjects: [{ id: "prior-project", name: "Prior Project" }], goals: [] },
      });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Plan" }));
    fireEvent.click(screen.getByRole("button", { name: "Quarter", exact: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Start planning" }));
    expect(screen.queryByRole("button", { name: "Continue planning" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next", exact: true }));
    for (const name of ["Start What went well", "Start What could improve"]) {
      fireEvent.click(screen.getByRole("button", { name }));
      expect(screen.getByText(/with Prior Project|for Prior Project/)).toBeTruthy();
      for (let n = 0; n < 6; n++)
        fireEvent.click(screen.getByRole("button", { name: "Next", exact: true }));
      fireEvent.click(screen.getByRole("button", { name: "Finish walkthrough", exact: true }));
    }
    expect(screen.queryByRole("button", { name: "Save and preview AI review" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Continue", exact: true }));
    expect(await screen.findByRole("heading", { name: "AI review", exact: true })).toBeTruthy();
    expect(await screen.findByText("The review is grounded in the saved quarter.")).toBeTruthy();
    expect(window.todu.planning.generateQuarterReview).toHaveBeenCalledWith(
      vi.mocked(window.todu.planning.getQuarterReview).mock.calls[1][0],
    );
    fireEvent.click(screen.getByRole("button", { name: "Choose Focus Projects" }));
    expect(
      await screen.findByRole("heading", { name: "Focus Projects", exact: true }),
    ).toBeTruthy();
    expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Priority" }).value).toBe(
      "high",
    );
    await waitFor(() =>
      expect(window.todu.project.list).toHaveBeenCalledWith({ priority: "high" }),
    );
    const search = screen.getByRole<HTMLInputElement>("searchbox", { name: "Search projects" });
    fireEvent.change(search, { target: { value: "draft search" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Status" }), {
      target: { value: "active" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: "Priority" }), {
      target: { value: "high" },
    });
    await waitFor(() =>
      expect(window.todu.project.list).toHaveBeenCalledWith({
        search: "draft search",
        status: "active",
        priority: "high",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Projects", exact: true }));
    expect(screen.queryByRole("searchbox", { name: "Search projects" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Plan", exact: true }));
    expect(screen.getByRole<HTMLInputElement>("searchbox", { name: "Search projects" }).value).toBe(
      "draft search",
    );
    expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Status" }).value).toBe(
      "active",
    );
    expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Priority" }).value).toBe(
      "high",
    );
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByRole<HTMLInputElement>("searchbox", { name: "Search projects" }).value).toBe(
      "",
    );
    const continuePlanning = screen.getByRole<HTMLButtonElement>("button", {
      name: "Continue planning",
    });
    await waitFor(() => expect(continuePlanning.disabled).toBe(false));
    fireEvent.click(continuePlanning);
    expect(screen.getByRole("heading", { name: "Set quarter goals" })).toBeTruthy();

    const assistant = screen.getByRole("region", { name: "Planning Assistant" });
    const main = screen.getByRole("main");
    expect(within(main).queryByRole("log", { name: "Goal chat messages" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Agent", exact: true })).toBeNull();
    expect(await within(assistant).findByText("Test planning model")).toBeTruthy();
    const composer = within(assistant).getByRole("textbox", { name: "Message goal assistant" });
    fireEvent.change(composer, { target: { value: "An unsent follow-up" } });
    fireEvent.click(within(assistant).getByRole("button", { name: "Suggest a goal" }));
    expect(await within(assistant).findByText("Try recording one complete demo.")).toBeTruthy();
    expect((composer as HTMLTextAreaElement).value).toBe("An unsent follow-up");
    expect(window.todu.planning.goalChat).toHaveBeenCalledWith(
      expect.objectContaining({
        section: "Music",
        messages: [
          {
            role: "user",
            text: "Suggest a goal and a concrete sign of progress for this quarter.",
          },
        ],
      }),
      expect.any(String),
    );
    expect(window.todu.planning.saveQuarter).not.toHaveBeenCalled();

    const pendingReply = Promise.withResolvers<null>();
    vi.mocked(window.todu.planning.goalChat).mockReturnValueOnce(pendingReply.promise);
    vi.mocked(window.todu.planning.abortGoalChat).mockImplementationOnce(async () => {
      pendingReply.resolve(null);
    });
    fireEvent.click(within(assistant).getByRole("button", { name: "Send" }));
    const stop = await within(assistant).findByRole("button", { name: "Stop" });
    fireEvent.click(stop);
    await within(assistant).findByRole("button", { name: "Send" });
    expect(window.todu.planning.abortGoalChat).toHaveBeenCalledWith(
      vi.mocked(window.todu.planning.goalChat).mock.lastCall?.[1],
    );
    expect((composer as HTMLTextAreaElement).value).toBe("An unsent follow-up");
    expect(within(assistant).queryByRole("alert")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Next", exact: true }));
    expect(within(assistant).getByText("Family")).toBeTruthy();
    expect(within(assistant).queryByText("Try recording one complete demo.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Projects", exact: true }));
    expect(screen.queryByRole("region", { name: "Planning Assistant" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Agent", exact: true })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Message agent" })).toBeTruthy();
    expect(await screen.findByText("Test planning model")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Suggest a goal" })).toBeNull();

    const priorQuarter = vi.mocked(window.todu.planning.getQuarter).mock.calls[1][0];
    expect(window.todu.planning.saveQuarterReview).toHaveBeenCalledWith(
      priorQuarter,
      expect.objectContaining({
        sections: expect.arrayContaining([expect.objectContaining({ id: "prior-project" })]),
      }),
    );
    expect(priorQuarter).not.toBe(vi.mocked(window.todu.planning.getQuarter).mock.calls[0][0]);
  });

  it("uses Settings order in the open saved plan and goal wizard", async ({ onTestFinished }) => {
    // Planning starts one week ago, so Today crosses from Q4 into Q1.
    vi.setSystemTime(new Date(2027, 0, 1, 12));
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const music = { id: "music", name: "Music" };
    const social = { id: "life-social", name: "Social" };
    let preferences = [music, social];
    window.todu.planning.readWorkspace = (key) => (key === "categories" ? preferences : undefined);
    const plan = {
      focusProjects: [],
      lifeCategories: [music, social],
      goals: [
        { ...music, outcome: "Learn trumpet", success: "Play a tune" },
        { ...social, outcome: "Host dinner", success: "Pick a date" },
      ],
    };
    vi.mocked(window.todu.planning.getQuarter).mockImplementation(async (period) => ({
      ok: true,
      value: period === "2027-Q1" ? plan : null,
    }));
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Plan" }));
    fireEvent.click(screen.getByRole("button", { name: "Quarter", exact: true }));
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    let goals = within(await screen.findByRole("region", { name: "Goals", exact: true }));
    expect(goals.getAllByRole("heading").map((heading) => heading.textContent)).toEqual([
      "Goals",
      "Music",
      "Social",
    ]);
    preferences = [social, music];
    act(() => {
      window.dispatchEvent(new Event("todu:life-categories-changed"));
    });
    goals = within(screen.getByRole("region", { name: "Goals", exact: true }));
    expect(goals.getAllByRole("heading").map((heading) => heading.textContent)).toEqual([
      "Goals",
      "Social",
      "Music",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Edit goals" }));
    expect(screen.getByRole("heading", { name: "Social" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next", exact: true }));
    expect(screen.getByRole("heading", { name: "Music" })).toBeTruthy();
  });

  it("keeps the finished category list when editing an open quarter after Settings changes", async () => {
    const oldGoal = {
      id: "music",
      name: "Music",
      outcome: "Learn trumpet",
      success: "Play a tune",
    };
    const newCategory = { id: "life-social", name: "Social" };
    window.todu.planning.readWorkspace = (key) =>
      key === "categories" ? [newCategory] : undefined;
    vi.mocked(window.todu.planning.getQuarter).mockResolvedValueOnce({
      ok: true,
      value: {
        focusProjects: [],
        lifeCategories: [{ id: "music", name: "Music" }],
        goals: [oldGoal],
      },
    });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Plan" }));
    fireEvent.click(screen.getByRole("button", { name: "Quarter", exact: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit goals" }));
    expect(screen.getByRole("heading", { name: "Music" })).toBeTruthy();
    expect(screen.getByText("Learn trumpet")).toBeTruthy();
    expect(screen.getByText("1 of 1")).toBeTruthy();
    const finish = screen.getByRole("button", { name: "Finish plan" });
    fireEvent.click(finish);
    await waitFor(() =>
      expect(window.todu.planning.saveQuarter).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          goals: [oldGoal],
          lifeCategories: [{ id: "music", name: "Music" }],
        }),
      ),
    );
  });

  it("syncs category changes during planning and fixes membership only after a successful save", async () => {
    const music = { id: "music", name: "Music" };
    const family = { id: "family", name: "Family" };
    const social = { id: "life-social", name: "Social" };
    const work = { id: "work", name: "Work" };
    let preferences = [music, family];
    window.todu.planning.readWorkspace = (key) => (key === "categories" ? preferences : undefined);
    const changeCategories = (list: typeof preferences) => {
      preferences = list;
      act(() => {
        window.dispatchEvent(new Event("todu:life-categories-changed"));
      });
    };
    const click = (name: string) =>
      fireEvent.click(screen.getByRole("button", { name, exact: true }));
    vi.mocked(window.todu.planning.getQuarterReview)
      .mockResolvedValueOnce({ ok: true, value: null })
      .mockResolvedValueOnce({
        ok: true,
        value: {
          impression: "",
          sections: [],
          analysis: {
            markdown: "Prior review",
            modelId: "test",
            promptVersion: "v1",
            generatedAt: "2026-12-22T12:00:00Z",
          },
        },
      });
    const save = vi.mocked(window.todu.planning.saveQuarter);
    save.mockRejectedValueOnce(new Error("Offline"));
    render(<App />);
    click("Plan");
    click("Quarter");
    fireEvent.click(await screen.findByRole("button", { name: "Resume planning" }));
    click("Choose Focus Projects");
    await waitFor(() =>
      expect(
        screen.getByRole<HTMLButtonElement>("button", { name: "Continue planning" }).disabled,
      ).toBe(false),
    );
    click("Continue planning");
    expect(screen.getByRole("heading", { name: "Music" })).toBeTruthy();
    changeCategories([social, family, music]);
    expect(screen.getByRole("heading", { name: "Music" })).toBeTruthy();
    expect(screen.getByText("3 of 3")).toBeTruthy();
    click("Back");
    expect(screen.getByRole("heading", { name: "Family" })).toBeTruthy();
    click("Back");
    expect(screen.getByRole("heading", { name: "Social" })).toBeTruthy();
    click("Next");
    click("Next");
    changeCategories([social, family]);
    expect(screen.getByRole("heading", { name: "Family" })).toBeTruthy();
    expect(screen.getByText("2 of 2")).toBeTruthy();
    click("Finish plan");
    await screen.findByText(/Could not save this quarter/);
    changeCategories([family, work]);
    expect(screen.getByText("1 of 2")).toBeTruthy();
    click("Next");
    expect(screen.getByRole("heading", { name: "Work" })).toBeTruthy();
    click("Finish plan");
    await screen.findByRole("button", { name: "Edit goals" });
    expect(save.mock.lastCall?.[1].lifeCategories).toEqual([family, work]);
    changeCategories([music]);
    click("Edit goals");
    expect(screen.getByRole("heading", { name: "Family" })).toBeTruthy();
    changeCategories([social]);
    click("Next");
    expect(screen.getByRole("heading", { name: "Work" })).toBeTruthy();
    click("Finish plan");
    await screen.findByRole("button", { name: "Edit goals" });
    expect(save.mock.lastCall?.[1].lifeCategories).toEqual([family, work]);
  });

  it("resumes a draft on the same category after changes and preserves project and category goals", async () => {
    const music = { id: "music", name: "Music" };
    const family = { id: "family", name: "Family" };
    const travel = { id: "life-travel", name: "Travel" };
    const project = { id: "demo", name: "Demo" };
    const projectGoal = { outcome: "Ship a demo", success: "One user" };
    const familyGoal = { outcome: "Take a trip", success: "Book tickets" };
    vi.mocked(window.todu.project.list).mockResolvedValue({
      ok: true,
      value: [
        {
          ...project,
          status: "active",
          priority: "high",
          authorizedAssigneeActorIds: [],
          createdAt: "2026-12-20T15:00:00Z",
          updatedAt: "2026-12-20T15:00:00Z",
        },
      ],
    });
    localStorage.setItem("todu:plan-quarter-selection", "2030-Q2");
    localStorage.setItem(
      "todu:quarter-workflow:v1:categories",
      JSON.stringify([travel, family, { id: "work", name: "Work" }]),
    );
    localStorage.setItem(
      "todu:quarter-workflow:v1:2030-Q2",
      JSON.stringify({
        screen: "planning",
        // The first Focus Project has since been deleted.
        step: 2,
        lifeCategories: [family, music],
        reflectionForPlan: true,
        impression: "",
        notes: {},
        completed: { "went-well": true, improve: true },
        goals: { demo: projectGoal, family: familyGoal, music: { outcome: "Play", success: "" } },
        draftFocusIds: ["deleted", project.id],
        focusIds: ["deleted", project.id],
        projectFilter: {},
      }),
    );
    const view = render(<App />);
    await screen.findByRole("heading", { name: "Family" });
    expect(screen.getByText("3 of 4")).toBeTruthy();
    view.unmount();
    render(<App />);
    await screen.findByRole("heading", { name: "Family" });
    expect(screen.getByText("3 of 4")).toBeTruthy();
    expect(screen.getByText("Take a trip")).toBeTruthy();
    expect(screen.getByText("Book tickets")).toBeTruthy();
    const click = (name: string) =>
      fireEvent.click(screen.getByRole("button", { name, exact: true }));
    click("Back");
    expect(screen.getByRole("heading", { name: "Travel" })).toBeTruthy();
    click("Back");
    expect(screen.getByRole("heading", { name: "Focus Projects · Demo" })).toBeTruthy();
    expect(screen.getByText("Ship a demo")).toBeTruthy();
    localStorage.setItem("todu:quarter-workflow:v1:categories", JSON.stringify([family, travel]));
    act(() => {
      window.dispatchEvent(new Event("todu:life-categories-changed"));
    });
    expect(screen.getByText("1 of 3")).toBeTruthy();
    click("Next");
    expect(screen.getByText("Take a trip")).toBeTruthy();
    click("Next");
    click("Finish plan");
    expect(window.todu.planning.saveQuarter).toHaveBeenCalledWith("2030-Q2", {
      focusProjects: [project],
      lifeCategories: [family, travel],
      goals: [
        { ...project, ...projectGoal },
        { ...family, ...familyGoal },
      ],
    });
    await screen.findByRole("button", { name: "Edit goals" });
  });

  it.each([false, true])(
    "waits for the full list despite a successful filtered search (cached: %s)",
    async (cached) => {
      if (cached) queryClient.setQueryData(["projects", "quarter", null], []);
      const key = "todu:quarter-workflow:v1:2030-Q1";
      localStorage.setItem("todu:plan-quarter-selection", "2030-Q1");
      localStorage.setItem(
        key,
        JSON.stringify({
          screen: "goals",
          step: 0,
          focusIds: null,
          draftFocusIds: [],
          projectFilter: { priority: "high" },
          reflectionForPlan: true,
          impression: "",
          notes: {},
          completed: { "went-well": true, improve: true },
          goals: {},
        }),
      );
      const project = {
        id: "demo",
        name: "Demo",
        status: "active" as const,
        priority: "high" as const,
        authorizedAssigneeActorIds: [],
        createdAt: "2026-12-20T15:00:00Z",
        updatedAt: "2026-12-20T15:00:00Z",
      };
      const list = vi.mocked(window.todu.project.list);
      list.mockImplementation(async (filter) => {
        if (!filter) throw new Error("Offline");
        return { ok: true, value: [project] };
      });
      render(<App />);
      await screen.findByText(/Could not load Focus Projects/, {}, { timeout: 4000 });
      expect(list).toHaveBeenCalledWith({ priority: "high" });
      expect(screen.queryByRole("button", { name: "Add Demo" })).toBeNull();
      list.mockResolvedValue({ ok: true, value: [project] });
      fireEvent.click(screen.getByRole("button", { name: "Retry" }));
      fireEvent.click(await screen.findByRole("button", { name: "Add Demo" }));
      expect(JSON.parse(localStorage.getItem(key) ?? "{}").draftFocusIds).toEqual(["demo"]);
    },
  );

  it("resolves a resumed project through the local daemon while offline", async () => {
    const key = "todu:quarter-workflow:v1:2030-Q3";
    localStorage.setItem("todu:plan-quarter-selection", "2030-Q3");
    localStorage.setItem(
      key,
      JSON.stringify({
        screen: "planning",
        step: 0,
        focusIds: ["demo"],
        draftFocusIds: ["demo"],
        projectFilter: {},
        reflectionForPlan: true,
        impression: "",
        notes: {},
        completed: { "went-well": true, improve: true },
        goals: { demo: { outcome: "Keep this project", success: "" } },
      }),
    );
    queryClient.setQueryData(["projects", "quarter", null], []);
    queryClient.setQueryData(["projects"], []);
    vi.mocked(window.todu.project.list).mockResolvedValue({
      ok: true,
      value: [
        {
          id: "demo",
          name: "Demo",
          status: "active",
          priority: "high",
          authorizedAssigneeActorIds: [],
          createdAt: "2026-12-20T15:00:00Z",
          updatedAt: "2026-12-20T15:00:00Z",
        },
      ],
    });
    const wasOnline = onlineManager.isOnline();
    onlineManager.setOnline(false);
    try {
      void queryClient.prefetchQuery({
        queryKey: ["projects"],
        staleTime: 0,
        queryFn: async () => [],
      });
      expect(queryClient.getQueryState(["projects"])?.fetchStatus).toBe("paused");
      render(<App />);
      await screen.findByRole("heading", { name: "Focus Projects · Demo" });
      expect(screen.getByText("Keep this project")).toBeTruthy();
      expect(JSON.parse(localStorage.getItem(key) ?? "{}").areaId).toBe("demo");
    } finally {
      onlineManager.setOnline(wasOnline);
    }
  });

  it.each([false, true])(
    "keeps the project step and draft intact until retry (cached: %s)",
    async (cached) => {
      if (cached) queryClient.setQueryData(["projects", "quarter", null], []);
      const key = "todu:quarter-workflow:v1:2030-Q4";
      const draft = JSON.stringify({
        screen: "planning",
        step: 0,
        lifeCategories: [{ id: "music", name: "Music" }],
        focusIds: ["demo"],
        draftFocusIds: ["demo"],
        projectFilter: {},
        reflectionForPlan: true,
        impression: "",
        notes: {},
        completed: { "went-well": true, improve: true },
        goals: { demo: { outcome: "Ship the demo", success: "First user" } },
      });
      localStorage.setItem("todu:plan-quarter-selection", "2030-Q4");
      localStorage.setItem(key, draft);
      vi.mocked(window.todu.project.list).mockRejectedValue(new Error("Offline"));
      render(<App />);
      await screen.findByText(/Could not load Focus Projects/, {}, { timeout: 4000 });
      expect(localStorage.getItem(key)).toBe(draft);
      expect(screen.queryByRole("button", { name: "Finish plan" })).toBeNull();
      vi.mocked(window.todu.project.list).mockResolvedValue({
        ok: true,
        value: [
          {
            id: "demo",
            name: "Demo",
            status: "active",
            priority: "high",
            authorizedAssigneeActorIds: [],
            createdAt: "2026-12-20T15:00:00Z",
            updatedAt: "2026-12-20T15:00:00Z",
          },
        ],
      });
      fireEvent.click(screen.getByRole("button", { name: "Retry" }));
      await screen.findByRole("heading", { name: "Focus Projects · Demo" });
      expect(screen.getByText("Ship the demo")).toBeTruthy();
      expect(window.todu.planning.saveQuarter).not.toHaveBeenCalled();
    },
  );

  it("restores edits against the finished plan, not a stale draft's category list", async () => {
    const music = { id: "music", name: "Music" };
    const family = { id: "family", name: "Family" };
    const travel = { id: "life-travel", name: "Travel" };
    const musicGoal = { ...music, outcome: "Perform live", success: "One show" };
    const edit = { outcome: "Plan a visit", success: "Pick dates" };
    vi.mocked(window.todu.planning.getQuarter).mockResolvedValueOnce({
      ok: true,
      value: { focusProjects: [], lifeCategories: [music, family], goals: [musicGoal] },
    });
    localStorage.setItem("todu:plan-quarter-selection", "2030-Q3");
    localStorage.setItem("todu:quarter-workflow:v1:categories", JSON.stringify([travel, family]));
    localStorage.setItem(
      "todu:quarter-workflow:v1:2030-Q3",
      JSON.stringify({
        screen: "planning",
        step: 1,
        lifeCategories: [travel, family],
        focusIds: [],
        draftFocusIds: [],
        reflectionForPlan: true,
        impression: "",
        notes: {},
        completed: { "went-well": true, improve: true },
        goals: { family: edit },
        projectFilter: {},
      }),
    );
    render(<App />);
    await screen.findByRole("heading", { name: "Family" });
    expect(screen.getByText("1 of 2")).toBeTruthy();
    expect(screen.getByText("Plan a visit")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next", exact: true }));
    expect(screen.getByText("Perform live")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Finish plan" }));
    await screen.findByRole("button", { name: "Edit goals" });
    expect(window.todu.planning.saveQuarter).toHaveBeenCalledWith("2030-Q3", {
      focusProjects: [],
      lifeCategories: [family, music],
      goals: [{ ...family, ...edit }, musicGoal],
    });
  });

  it("opens a saved quarter and goal step on app launch", async () => {
    window.todu.planning.readWorkspace = (key) => {
      if (key === "selection") return "2027-Q1";
      if (key === "2027-Q1")
        return {
          screen: "planning",
          step: 1,
          lifeCategories: [
            { id: "music", name: "Music" },
            { id: "family", name: "Family" },
          ],
          reflectionForPlan: true,
          impression: "",
          notes: {},
          completed: { "went-well": true, improve: true },
          goals: { family: { outcome: "Take a weekend trip", success: "Book one trip" } },
          draftFocusIds: [],
          focusIds: [],
          projectFilter: { priority: "high" },
        };
    };
    render(<App />);
    const assistant = await screen.findByRole("region", { name: "Planning Assistant" });
    expect(within(assistant).getByText("Family")).toBeTruthy();
    expect(within(assistant).getByRole("textbox", { name: "Message goal assistant" })).toBeTruthy();
    expect(screen.getByText("Take a weekend trip")).toBeTruthy();
    expect(screen.getByText("Book one trip")).toBeTruthy();
  });
});
