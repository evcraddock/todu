#!/usr/bin/env node

import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { createDaemonLogger, resolveDaemonLogLevelFromEnv } from "./logger.js";
import { runDaemonEntrypoint } from "./run-daemon.js";

function isMainModule(entry: string | undefined): boolean {
  if (!entry) return false;
  if (pathToFileURL(entry).href === import.meta.url) return true;

  // npm points its command at this file through a symlink on Unix.
  try {
    return pathToFileURL(realpathSync(entry)).href === import.meta.url;
  } catch {
    return false;
  }
}

if (isMainModule(process.argv[1])) {
  runDaemonEntrypoint().catch((error: unknown) => {
    const logger = createDaemonLogger({
      component: "daemon.entrypoint",
      level: resolveDaemonLogLevelFromEnv(process.env),
    });

    logger.error("daemon process failed", {
      error: error instanceof Error ? error.message : String(error),
    });

    process.exitCode = 1;
  });
}
