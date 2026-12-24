import type { ProjectFilter } from "@todu/core/browser";
import { ProjectFilterBar } from "./ProjectFilterBar.js";

type ProjectChoice = { id: string; name: string };

export function FocusProjectPicker({
  projectFilter,
  setProjectFilter,
  selectedProjects,
  candidates,
  hasProjectFilter,
  isProjectSearchLoading,
  isProjectSearchError,
  onAdd,
  onRemove,
}: {
  projectFilter: ProjectFilter;
  setProjectFilter: (filter: ProjectFilter) => void;
  selectedProjects: ProjectChoice[];
  candidates: ProjectChoice[];
  hasProjectFilter: boolean;
  isProjectSearchLoading: boolean;
  isProjectSearchError: boolean;
  onAdd: (project: ProjectChoice) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <>
      <ProjectFilterBar filter={projectFilter} onFilterChange={setProjectFilter} />
      <div className="quarter-walkthrough-options">
        <section aria-label="Selected projects">
          <h4>Selected{selectedProjects.length > 0 ? ` (${selectedProjects.length})` : ""}</h4>
          {selectedProjects.length === 0 ? (
            <p>No projects selected yet.</p>
          ) : (
            <ul className="quarter-picker-list">
              {selectedProjects.map((project) => (
                <li key={project.id}>
                  <span>{project.name}</span>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    aria-label={`Remove ${project.name}`}
                    onClick={() => onRemove(project.id)}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-label="Find projects">
          <h4>{hasProjectFilter ? "Search results" : "Available projects"}</h4>
          {isProjectSearchLoading ? (
            <p>Loading projects…</p>
          ) : isProjectSearchError ? (
            <p>Couldn’t load projects.</p>
          ) : candidates.length === 0 ? (
            <p>
              {hasProjectFilter
                ? "No unselected projects match your filters."
                : "No unselected projects."}
            </p>
          ) : (
            <ul className="quarter-picker-list quarter-picker-results">
              {candidates.map((project) => (
                <li key={project.id}>
                  <span>{project.name}</span>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    aria-label={`Add ${project.name}`}
                    onClick={() => onAdd(project)}
                  >
                    Add
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
