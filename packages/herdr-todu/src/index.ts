#!/usr/bin/env node
import { parseArgs } from "node:util";
import { getConfigPath, loadConfig, resolveDataDir } from "@todu/cli/dist/config.js";
import {
  formatDaemonCommandError,
  resolveDaemonSocketPath,
} from "@todu/cli/dist/daemon-command-client.js";
import { createDaemonTransportClient } from "@todu/cli/dist/daemon-transport.js";
import { isTaskPriority, isTaskStatus } from "@todu/core";
import { installMod } from "./install-mod.js";
import { editTask, listProjects, panelData } from "./panel-data.js";
import { repositoryAt } from "./repository.js";

async function main() {
  const {
    positionals: [cmd, id, ...rest],
    values: { status, priority, project },
  } = parseArgs({
    allowPositionals: true,
    options: {
      project: { type: "string" },
      status: { type: "string" },
      priority: { type: "string" },
    },
  });
  if (cmd === "install-mod") {
    if (
      id !== undefined ||
      rest.length ||
      Object.values({ status, priority, project }).some((v) => v !== undefined)
    )
      throw new Error("Usage: herdr-todu install-mod");
    return { installed: await installMod() };
  }
  if (status !== undefined && status !== "all" && !isTaskStatus(status))
    throw new Error("Invalid status filter.");
  if (priority !== undefined && !isTaskPriority(priority))
    throw new Error("Invalid priority filter.");
  if (
    !(
      (cmd === "projects" && !id && !status && !priority && !project) ||
      (cmd === "update" &&
        id &&
        project &&
        ((status && status !== "all" && priority === undefined) ||
          (priority && status === undefined))) ||
      (cmd === "tasks" && id === undefined) ||
      (cmd === "detail" && id && status === undefined && priority === undefined)
    ) ||
    rest.length
  ) {
    throw new Error(
      "Usage: herdr-todu projects | tasks [--project ID] [--status STATUS] [--priority PRIORITY] | detail TASK_ID [--project ID] | update TASK_ID --project ID (--status STATUS | --priority PRIORITY)",
    );
  }
  const config = getConfigPath();
  const socketPath = resolveDaemonSocketPath(resolveDataDir(config, loadConfig(config)));
  const client = createDaemonTransportClient({ socketPath });
  const request = async <T>(method: string, params?: Record<string, unknown>) => {
    const result = await client.request<T>(method, params);
    if (!result.ok) throw new Error(formatDaemonCommandError(result.error));
    return result.value;
  };
  if (cmd === "update") {
    if (id && project && status && isTaskStatus(status))
      return editTask(request, project, id, { status });
    if (id && project && priority) return editTask(request, project, id, { priority });
    throw new Error("Choose one task status or priority.");
  }
  if (cmd === "projects") return listProjects(request);
  const scope = project ? { projectId: project } : await repositoryAt(process.cwd());
  return panelData(scope, request, id, { status, priority });
}

main()
  .then((value) => console.log(JSON.stringify(value)))
  .catch((error) => {
    console.error(error instanceof Error ? error.message : "Cannot read Todu data.");
    process.exitCode = 1;
  });
