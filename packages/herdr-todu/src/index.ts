#!/usr/bin/env node
import { getConfigPath, loadConfig, resolveDataDir } from "@todu/cli/dist/config.js";
import {
  formatDaemonCommandError,
  resolveDaemonSocketPath,
} from "@todu/cli/dist/daemon-command-client.js";
import { createDaemonTransportClient } from "@todu/cli/dist/daemon-transport.js";
import { panelData } from "./panel-data.js";
import { repositoryAt } from "./repository.js";

async function main() {
  const [cmd, id, ...rest] = process.argv.slice(2);
  if (!((cmd === "tasks" && !id) || (cmd === "detail" && id)) || rest.length) {
    throw new Error(
      "Usage: herdr-todu tasks | herdr-todu detail TASK_ID (run inside the repository)",
    );
  }
  const repo = await repositoryAt(process.cwd());
  const config = getConfigPath();
  const socketPath = resolveDaemonSocketPath(resolveDataDir(config, loadConfig(config)));
  const client = createDaemonTransportClient({ socketPath });
  return panelData(
    repo,
    async <T>(method: string, params?: Record<string, unknown>) => {
      const result = await client.request<T>(method, params);
      if (!result.ok) throw new Error(formatDaemonCommandError(result.error));
      return result.value;
    },
    id,
  );
}

main()
  .then((value) => console.log(JSON.stringify(value)))
  .catch((error) => {
    console.error(error instanceof Error ? error.message : "Cannot read Todu data.");
    process.exitCode = 1;
  });
