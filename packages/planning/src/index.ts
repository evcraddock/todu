import { createRequire } from "node:module";
import type { WorkerPluginRegistration } from "@todu/core";

const { version } = createRequire(import.meta.url)("../package.json") as { version: string };

export const workerPlugin: WorkerPluginRegistration = {
  manifest: {
    name: "planning",
    version,
    worker: {
      type: "planning",
      requiredDomains: [],
    },
  },

  createRuntime() {
    return {
      start() {
        return {
          stop() {
            // The prototype does not allocate any resources.
          },
        };
      },
    };
  },
};
