/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App.js";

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
vi.mock("./components/AgentPane.js", () => ({ AgentPane: () => null }));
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
vi.mock("./hooks/useAgentPane.js", () => ({ useAgentPane: () => ({ toggle: vi.fn() }) }));

beforeEach(() => {
  Object.defineProperty(window, "todu", {
    configurable: true,
    value: {
      on: vi.fn(() => vi.fn()),
      project: { list: vi.fn().mockResolvedValue({ ok: true, value: [] }) },
      planning: {
        getQuarter: vi.fn().mockResolvedValue({ ok: true, value: null }),
        getQuarterReview: vi.fn().mockResolvedValue({ ok: true, value: null }),
        saveQuarterReview: vi.fn().mockResolvedValue({ ok: true, value: null }),
        saveQuarter: vi.fn().mockResolvedValue({ ok: true, value: null }),
      },
    },
  });
});

afterEach(cleanup);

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
  it("always opens Plan without a separate Review entry or a plugin", () => {
    render(<App />);
    expect(screen.queryByRole("button", { name: "Review" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Plan" }));
    expect(screen.getByRole("heading", { name: "Plan" })).toBeTruthy();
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
  it("reopens the prior review from a saved plan, with the two passes rendered separately", async () => {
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
    const showReview = await screen.findByRole("button", { name: /^View .* review$/ });
    expect(showReview.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Quarter reflection")).toBeNull();
    fireEvent.click(showReview);
    expect(screen.getByRole("heading", { name: "Quarter plan", exact: true })).toBeTruthy();
    expect(screen.getByText("Quarter reflection").tagName).toBe("STRONG");
    expect(screen.getByRole("heading", { name: "What went well" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "What could improve" })).toBeTruthy();
    expect(screen.getByText("Finished a rough take.")).toBeTruthy();
    expect(screen.getByText("Set aside a shorter practice slot.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Hide .* review$/ }));
    expect(screen.queryByText("Quarter reflection")).toBeNull();
    expect(screen.getByRole("heading", { name: "Quarter plan", exact: true })).toBeTruthy();
  });

  it("shows the selected quarter’s saved review below its plan by default", async () => {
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
    expect(await screen.findByText("Own quarter impression")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Quarter plan", exact: true })).toBeTruthy();
    const wins = screen.getByText("What went well", { selector: "summary" });
    const improvements = screen.getByText("What could improve", { selector: "summary" });
    expect(wins.closest("details")?.open).toBe(false);
    expect(improvements.closest("details")?.open).toBe(false);
    fireEvent.click(wins);
    expect(wins.closest("details")?.open).toBe(true);
    expect(screen.getByText("Recorded a rough take.").closest("details")).toBe(wins.parentElement);
    expect(improvements.closest("details")?.open).toBe(false);
  });

  it("opens prior-quarter reflections for editing even if there is a saved review", async () => {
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
    fireEvent.click(await screen.findByRole("button", { name: "Start planning" }));
    expect(screen.getByRole("heading", { name: "Overall impression" })).toBeTruthy();
    expect(
      screen.getByText("Existing quarter impression").closest('[contenteditable="true"]'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next", exact: true }));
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
    const priorQuarter = vi.mocked(window.todu.planning.getQuarter).mock.calls[1][0];
    expect(window.todu.planning.saveQuarterReview).toHaveBeenCalledWith(
      priorQuarter,
      expect.objectContaining({
        sections: expect.arrayContaining([expect.objectContaining({ id: "prior-project" })]),
      }),
    );
    expect(priorQuarter).not.toBe(vi.mocked(window.todu.planning.getQuarter).mock.calls[0][0]);
  });
});
