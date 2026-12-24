import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startDaemonProcess } from "./process.js";

describe("startDaemonProcess", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "todu-daemon-process-test-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it.skipIf(process.platform === "win32")("starts from an npm-style command symlink", async () => {
    const entry = path.join(tmpDir, "todu-daemon");
    const target = path.resolve(import.meta.dirname, "../dist/entrypoint.js");
    fs.symlinkSync(target, entry);
    const socketPath = path.join(tmpDir, "daemon.sock");
    const configPath = path.join(tmpDir, "config.yaml");
    fs.writeFileSync(configPath, "{}");
    const child = spawn(process.execPath, [entry], {
      env: {
        ...process.env,
        TODU_CONFIG: configPath,
        TODU_DATA_DIR: tmpDir,
        TODU_DAEMON_SOCKET: socketPath,
        TODU_SYNC_ENABLED: "false",
      },
      stdio: "ignore",
    });
    const exited = once(child, "exit");
    try {
      await vi.waitFor(() => {
        expect(child.exitCode).toBeNull();
        expect(fs.existsSync(socketPath)).toBe(true);
      });
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
      await exited;
    }
  });

  it("runs lifecycle hooks and shuts down cleanly", async () => {
    const events: string[] = [];

    const daemon = await startDaemonProcess(
      { storagePath: tmpDir, role: "authority" },
      {
        registerSignalHandlers: false,
        hooks: {
          onStarted: (status) => {
            events.push(`started:${status.role}`);
          },
          onStopping: (reason) => {
            events.push(`stopping:${reason}`);
          },
          onStopped: () => {
            events.push("stopped");
          },
        },
      },
    );

    expect(daemon.runtime.status().state).toBe("running");

    const socketPath = daemon.runtime.config().socketPath;
    expect(fs.existsSync(socketPath)).toBe(true);

    await daemon.stop("test");
    await daemon.waitForShutdown();

    expect(daemon.runtime.status().state).toBe("stopped");
    expect(fs.existsSync(socketPath)).toBe(false);
    expect(events).toEqual(["started:authority", "stopping:test", "stopped"]);
  });
});
