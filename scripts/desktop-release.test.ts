import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { DAEMON_PROTOCOL_VERSION } from "@todu/core";
import { afterEach, describe, expect, it } from "vitest";
import { parse } from "yaml";

const rootDir = path.resolve(import.meta.dirname, "..");
const temporaryDirs: string[] = [];
const workflow = readFileSync(path.join(rootDir, ".github/workflows/release.yml"), "utf8");
const manifest = JSON.parse(
  readFileSync(path.join(rootDir, "packages/electron/package.json"), "utf8"),
);
const rootManifest = JSON.parse(readFileSync(path.join(rootDir, "package.json"), "utf8"));
const config = parse(
  readFileSync(path.join(rootDir, "packages/electron/electron-builder.yml"), "utf8"),
);
const ci = parse(readFileSync(path.join(rootDir, ".github/workflows/ci.yml"), "utf8"));
const release = parse(workflow);
const makefile = readFileSync(path.join(rootDir, "Makefile"), "utf8");

afterEach(() => {
  for (const directory of temporaryDirs.splice(0)) rmSync(directory, { recursive: true });
});

function releaseFixture(): string {
  const directory = mkdtempSync(path.join(os.tmpdir(), "todu-desktop-release-"));
  temporaryDirs.push(directory);
  writeFileSync(
    path.join(directory, "package.json"),
    JSON.stringify({ version: "1.2.3", private: true }),
  );
  for (const name of ["electron", "cli", "daemon", "core", "engine"]) {
    mkdirSync(path.join(directory, "packages", name), { recursive: true });
    writeFileSync(
      path.join(directory, "packages", name, "package.json"),
      JSON.stringify({
        version: name === "electron" ? "1.2.3" : "4.5.6",
        private: name === "electron",
      }),
    );
  }
  return directory;
}

async function packagedFixture() {
  const directory = releaseFixture();
  const appDir = path.join(directory, "app");
  const appPath = path.join(directory, "app.asar");
  const write = (name: string, content: string) => {
    mkdirSync(path.dirname(path.join(appDir, name)), { recursive: true });
    writeFileSync(path.join(appDir, name), content);
  };
  writeFileSync(
    path.join(directory, "packages/electron/package.json"),
    JSON.stringify({ version: "1.2.3", private: true, devDependencies: { electron: "41.10.7" } }),
  );
  write("package.json", JSON.stringify({ version: "1.2.3" }));
  write("node_modules/bignumber.js/index.js", "// Package directories may end in .js\n");
  write(
    "dist/desktop-runtime.json",
    JSON.stringify({
      electron: "1.2.3",
      daemon: "4.5.6",
      core: "4.5.6",
      engine: "4.5.6",
      cli: "4.5.6",
      electronRuntime: "41.10.7",
    }),
  );
  write("node_modules/@todu/core/package.json", JSON.stringify({ version: "4.5.6" }));
  const pack = () => {
    // The ASAR API resolves before its writable finishes; CLI exit drains fixture writes.
    const result = spawnSync(
      process.execPath,
      [path.join(rootDir, "node_modules/@electron/asar/bin/asar.js"), "pack", appDir, appPath],
      { encoding: "utf8" },
    );
    expect(result.status, result.stderr).toBe(0);
  };
  await pack();
  return { directory, appPath, write, pack };
}

function validateTag(tag: string, directory: string) {
  return spawnSync(
    process.execPath,
    [path.join(rootDir, "scripts/validate-desktop-release.mjs"), tag, "--root-dir", directory],
    { encoding: "utf8" },
  );
}

describe("desktop release metadata", () => {
  it("uses one exact Electron dependency without a packaging override", () => {
    expect(manifest.devDependencies.electron).toMatch(/^\d+\.\d+\.\d+$/);
    expect(rootManifest.devDependencies.electron).toBeUndefined();
    expect(config.electronVersion).toBeUndefined();
  });

  it("only includes the assistant worker, not a platform CLI", () => {
    expect(config.extraResources).toEqual([
      {
        from: "assistant-worker",
        to: "assistant-worker",
        filter: expect.arrayContaining([
          "package.json",
          "worker.mjs",
          "quarterly-review-prompt.mjs",
          "prompts/*.md",
        ]),
      },
      {
        from: "assistant-worker/node_modules",
        to: "assistant-worker/node_modules",
        filter: expect.arrayContaining(["**/*"]),
      },
    ]);
    expect(config.afterPack).toBe("./scripts/validate-assistant-worker.mjs");
    for (const platform of ["linux", "mac", "win"])
      expect(config[platform].extraResources).toBeUndefined();
    expect(config.deb.afterInstall).toBeUndefined();
    expect(config.deb.afterRemove).toBeUndefined();
    expect(config.nsis.include).toBeUndefined();
  });

  it("uses an installer-safe executable and consistent Linux desktop identity", () => {
    expect(config.linux.executableName).toBe("todu");
    expect(manifest.desktopName).toBe("todu.desktop");
    expect(config.linux.syncDesktopName).toBe(true);
  });

  it("downloads the generated AppImage name and verifies installers before installation", () => {
    const linux = readFileSync(path.join(rootDir, "scripts/install-linux.sh"), "utf8");
    const mac = readFileSync(path.join(rootDir, "scripts/install-mac.sh"), "utf8");
    expect(linux).toContain('APPIMAGE_ARCH="x86_64"');
    for (const script of [linux, mac]) expect(script).toContain("SHA256SUMS.txt");
    expect(linux.indexOf("sha256sum --check")).toBeLessThan(linux.indexOf("install -m 755"));
    expect(mac.indexOf("shasum -a 256 -c")).toBeLessThan(mac.indexOf('rm -rf "$TARGET_PATH"'));
  });

  it("keeps private desktop and root versions aligned", () => {
    expect(rootManifest.version).toBe(manifest.version);
    expect(rootManifest.private).toBe(true);
    expect(manifest.private).toBe(true);
  });

  it("stages release assets privately until signing and checksum finalization", () => {
    const publish = release.jobs.release.steps.find((step: { uses?: string }) =>
      step.uses?.startsWith("softprops/action-gh-release@"),
    );
    expect(publish.with.draft).toBe(true);
    expect(publish.with.files).toBe("release-assets/*");
  });

  it("accepts a matching desktop tag with independent companion versions", () => {
    const result = validateTag("v1.2.3", releaseFixture());
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      desktop: "1.2.3",
      cli: "4.5.6",
      daemon: "4.5.6",
    });
  });

  it.each(["1.2.3", "v1.2", "v1.2.4", "v1.2.3;echo bad"])(
    "rejects invalid or mismatched tag %s",
    (tag) => {
      expect(validateTag(tag, releaseFixture()).status).not.toBe(0);
    },
  );

  it("rejects mismatched source metadata rather than renaming installers", () => {
    const directory = releaseFixture();
    writeFileSync(
      path.join(directory, "package.json"),
      JSON.stringify({ version: "1.2.4", private: true }),
    );
    const result = validateTag("v1.2.3", directory);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("Root/desktop version mismatch");
  });

  it("validates the requested tag's checkout and builds only its resolved commit", () => {
    expect(workflow).toMatch(/ref: \$\{\{ github\.event\.inputs\.tag \|\| github\.ref \}\}/);
    expect(workflow.match(/ref: \$\{\{ needs.validate.outputs.source_sha \}\}/g)).toHaveLength(3);
    expect(workflow).toContain('node scripts/validate-desktop-release.mjs "$TAG"');
  });

  it("does not invent a matching npm companion version or hide missing installers", () => {
    expect(workflow).not.toMatch(/@todu\/cli@\$\{VERSION\}/);
    expect(workflow).not.toMatch(/cp artifacts\/electron-.*\|\| true/);
    expect(workflow).not.toMatch(/cp artifacts\/electron-.*\*/);
    for (const suffix of ["linux-x86_64.AppImage", "linux-amd64.deb", "mac-arm64.dmg"])
      expect(workflow).toContain(`${suffix}" release-assets/`);
    expect(workflow.match(/cp "artifacts\/electron-/g)).toHaveLength(3);
    expect(workflow).toContain("validate:desktop:linux");
    expect(workflow).toContain("validate:desktop:mac");
  });
});

describe("Apple Silicon-only macOS support", () => {
  it("keeps desktop packaging out of CI", () => {
    expect(Object.keys(ci.jobs)).toEqual(["check"]);
    expect(ci.jobs.check["runs-on"]).toBe("ubuntu-latest");
  });

  it("keeps integration suites out of pull request and release workflows", () => {
    const unitStep = ci.jobs.check.steps.find(
      (step: { name?: string }) => step.name === "Unit tests",
    );
    expect(unitStep?.run).toMatch(/^\s*make test\s*$/m);
    for (const file of readdirSync(path.join(rootDir, ".github/workflows"))) {
      if (!/\.ya?ml$/.test(file)) continue;
      const source = readFileSync(path.join(rootDir, ".github/workflows", file), "utf8");
      expect(source, file).not.toMatch(
        /\bmake test-(?:all|integration|sync-server-integration)\b|\bnpm run test:(?:all|integration|sync-server-integration)\b|\.integration\.test\./,
      );
    }
  });

  it("builds and collects only arm64 macOS artifacts while preserving other platforms", () => {
    expect(release.jobs["build-macos"]["runs-on"]).toBe("macos-15");
    expect(workflow).not.toMatch(/darwin-x64|mac-x64|macos-latest|macos-15-intel/);
    expect(makefile).not.toContain("bun-darwin-x64");
    expect(workflow).not.toMatch(/todu-cli-|Upload CLI|setup-bun/);
    expect(config.mac.target).toEqual([{ target: "dmg", arch: ["arm64"] }]);
    expect(config.linux.target).toEqual([
      { target: "deb", arch: ["x64"] },
      { target: "AppImage", arch: ["x64"] },
    ]);
    expect(config.win.target).toEqual([{ target: "nsis", arch: ["x64"] }]);
    expect(manifest.scripts["dist:mac"]).toMatch(/--mac --arm64$/);
    expect(manifest.scripts["dist:mac:dir"]).toMatch(/--mac dir --arm64$/);
    expect(manifest.scripts["validate:desktop:mac"]).toContain("mac-arm64/todu.app");
    expect(makefile).toContain("node packages/electron/scripts/macos-support.mjs");
    expect(makefile).not.toContain("dist:mac:dir -- --$$(node -p process.arch)");
    expect(workflow).toContain("sha256sum * > SHA256SUMS.txt");
  });

  it("rejects Intel/universal packaging overrides before packing and permits other targets", async () => {
    const { beforePack, assertSupportedMacArch } = await import(
      "../packages/electron/scripts/macos-support.mjs"
    );
    const { Arch } = await import("builder-util");
    expect(config.beforePack).toBe("./scripts/macos-support.mjs");
    expect(() => beforePack({ electronPlatformName: "darwin", arch: Arch.arm64 })).not.toThrow();
    for (const arch of [Arch.x64, Arch.universal, Arch.ia32])
      expect(() => beforePack({ electronPlatformName: "darwin", arch })).toThrow(
        /Apple Silicon.*arm64/,
      );
    for (const platform of ["linux", "win32"])
      expect(() => beforePack({ electronPlatformName: platform, arch: Arch.x64 })).not.toThrow();
    expect(() => assertSupportedMacArch({ platform: "darwin", arch: "x64" })).toThrow(
      /Apple Silicon/,
    );
    expect(() => assertSupportedMacArch({ platform: "darwin", arch: "arm64" })).not.toThrow();
    expect(() => assertSupportedMacArch({ platform: "linux", arch: "x64" })).not.toThrow();
  });

  it("does not validate an old Intel bundle when the requested arm64 bundle is missing", () => {
    const directory = releaseFixture();
    mkdirSync(path.join(directory, "mac/todu.app"), { recursive: true });
    const result = spawnSync(
      process.execPath,
      [
        path.join(rootDir, "packages/electron/scripts/validate-desktop.mjs"),
        "--app-bundle",
        path.join(directory, "mac-arm64/todu.app"),
      ],
      { encoding: "utf8" },
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("App bundle not found");
    expect(result.stderr).toContain("mac-arm64/todu.app");
  });
});

function runMacInstaller({
  arch,
  hardwareArm64 = "0",
  sysctlFails = false,
}: {
  arch: string;
  hardwareArm64?: string;
  sysctlFails?: boolean;
}) {
  const directory = mkdtempSync(path.join(os.tmpdir(), "todu-mac-installer-"));
  temporaryDirs.push(directory);
  const bin = path.join(directory, "bin");
  const download = path.join(directory, "download");
  const log = path.join(directory, "commands.log");
  mkdirSync(bin);
  mkdirSync(download);
  writeFileSync(log, "");
  const mock = (name: string, body: string) =>
    writeFileSync(
      path.join(bin, name),
      `#!/bin/bash\nprintf '%s\\n' "${name} $*" >> "$COMMAND_LOG"\n${body}\n`,
      { mode: 0o755 },
    );
  mock("uname", `printf '%s\\n' '${arch}'`);
  mock("sysctl", sysctlFails ? "exit 1" : `printf '%s\\n' '${hardwareArm64}'`);
  mock("mktemp", 'printf "%s\\n" "$DOWNLOAD_DIR"');
  mock("curl", "exit 91");
  for (const command of ["rm", "hdiutil", "ditto", "shasum"]) mock(command, "exit 0");
  const result = spawnSync("bash", [path.join(rootDir, "scripts/install-mac.sh"), "1.2.3"], {
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      HOME: directory,
      COMMAND_LOG: log,
      DOWNLOAD_DIR: download,
    },
    encoding: "utf8",
  });
  return { result, commands: readFileSync(log, "utf8") };
}

describe("macOS installer architecture eligibility", () => {
  it.each([
    { arch: "arm64", hardwareArm64: "1" },
    { arch: "x86_64", hardwareArm64: "1" },
  ])("selects arm64 on native or translated Apple Silicon: $arch", (options) => {
    const { result, commands } = runMacInstaller(options);
    expect(result.status).toBe(91);
    expect(commands).toContain("todu-1.2.3-mac-arm64.dmg");
    expect(commands).not.toContain("mac-x64");
    expect(commands).not.toMatch(/^hdiutil|^ditto|^shasum/m);
  });

  it.each([
    { arch: "x86_64", hardwareArm64: "0" },
    { arch: "x86_64", sysctlFails: true },
    { arch: "unknown" },
  ])(
    "rejects unsupported or unverified hardware before side effects: $arch $sysctlFails",
    (options) => {
      const { result, commands } = runMacInstaller(options);
      expect(result.status).toBe(1);
      expect(result.stdout + result.stderr).toMatch(/Apple Silicon.*arm64/);
      expect(commands).not.toMatch(/^(curl|mktemp|rm|hdiutil|ditto|shasum)\b/m);
    },
  );
});

describe("packaged desktop contents", () => {
  it("accepts source-matching component metadata and daemon modules", async () => {
    const fixture = await packagedFixture();
    const { validatePackagedContents } = await import(
      "../packages/electron/scripts/desktop-validation.mjs"
    );
    expect(
      validatePackagedContents({ appPath: fixture.appPath, rootDir: fixture.directory }),
    ).toMatchObject({ electronRuntime: "41.10.7", daemon: "4.5.6" });
  });

  it.each([
    ["node_modules/sprintf-js/index.js", "// affected package"],
    ["node_modules/roarr/index.js", "// affected package"],
    ["node_modules/global-agent/index.js", "// affected package"],
    ["node_modules/@electron/get/index.js", "// affected package"],
    ["dist/main/index.js", 'require("global-agent")'],
  ])("rejects affected packaging-tool code at %s", async (name, content) => {
    const fixture = await packagedFixture();
    fixture.write(name, content);
    await fixture.pack();
    const { validatePackagedContents } = await import(
      "../packages/electron/scripts/desktop-validation.mjs"
    );
    expect(() =>
      validatePackagedContents({ appPath: fixture.appPath, rootDir: fixture.directory }),
    ).toThrow(/Affected build-tool/);
  });

  it.each([
    "dist/daemon/runtime.js",
    "node_modules/@todu/engine/index.js",
    "node_modules/@todu/cli/index.js",
  ])("rejects desktop service runtime at %s", async (filename) => {
    const fixture = await packagedFixture();
    fixture.write(filename, "// Unexpected service code\n");
    await fixture.pack();
    const { validatePackagedContents } = await import(
      "../packages/electron/scripts/desktop-validation.mjs"
    );
    expect(() =>
      validatePackagedContents({ appPath: fixture.appPath, rootDir: fixture.directory }),
    ).toThrow("Desktop bundle contains a CLI, engine, or daemon runtime");
  });
});

describe("packaged desktop validation isolation", () => {
  it("rejects a worker whose dependencies were omitted from the app", async () => {
    const { validateAssistantWorker } = await import(
      "../packages/electron/scripts/validate-assistant-worker.mjs"
    );
    const directory = releaseFixture();
    const worker = path.join(directory, "assistant-worker");
    mkdirSync(worker);
    writeFileSync(
      path.join(worker, "package.json"),
      readFileSync(path.join(rootDir, "packages/electron/assistant-worker/package.json")),
    );
    await expect(validateAssistantWorker(directory)).rejects.toThrow(/node_modules/);
  });

  it("waits beyond socket admission until the catalog is actually ready", async () => {
    const { waitForCatalog } = await import("../packages/electron/scripts/desktop-validation.mjs");
    let calls = 0;
    const request = async () => ({
      protocolVersion: DAEMON_PROTOCOL_VERSION,
      catalog: { id: ++calls === 1 ? null : "ready-catalog" },
    });
    expect(await waitForCatalog({ request })).toMatchObject({ catalog: { id: "ready-catalog" } });
    expect(calls).toBe(2);
  });

  it("fails bounded readiness when an admitted connection never gets a catalog", async () => {
    const { waitForCatalog } = await import("../packages/electron/scripts/desktop-validation.mjs");
    await expect(
      waitForCatalog({
        request: async () => ({ protocolVersion: DAEMON_PROTOCOL_VERSION, catalog: { id: null } }),
        timeoutMs: 1,
      }),
    ).rejects.toThrow("readiness deadline");
  });

  it("ignores host daemon/plugin/sync overrides and supplies explicit fixture config", async () => {
    const { createValidationEnv } = await import(
      "../packages/electron/scripts/desktop-validation.mjs"
    );
    const directory = releaseFixture();
    const env = createValidationEnv({
      fixtureDir: directory,
      parentEnv: {
        HOME: "/host/home",
        XDG_CONFIG_HOME: "/host/config",
        TODU_CONFIG: "/host/config.yaml",
        TODU_DAEMON_SOCKET: "/host/daemon.sock",
        TODU_DAEMON_PLUGIN_PATHS: "/host/plugin.mjs",
        TODU_SYNC_SERVER: "wss://host.example",
        TODU_SYNC_ENABLED: "true",
        TODU_DAEMON_VERSION: "host-version",
        PATH: process.env.PATH,
      },
    });
    expect(env.HOME).toBe(directory);
    expect(env.XDG_CONFIG_HOME).toBe(path.join(directory, "config"));
    expect(env.TODU_CONFIG).toBe(path.join(directory, "config.yaml"));
    expect(env.TODU_DAEMON_SOCKET).toBe(path.join(directory, "daemon.sock"));
    expect(env.TODU_SYNC_ENABLED).toBe("false");
    expect(env.TODU_SYNC_SERVER).toBe("");
    expect(env.TODU_DAEMON_PLUGIN_PATHS).toBeUndefined();
    expect(env.TODU_DAEMON_VERSION).toBeUndefined();
  });

  it("rejects forced termination rather than certifying storage completion", async () => {
    const { stopValidatedProcess } = await import(
      "../packages/electron/scripts/desktop-validation.mjs"
    );
    const child = (await import("node:child_process")).spawn(
      process.execPath,
      ["-e", "process.on('SIGTERM',()=>{});console.log('ready');setInterval(()=>{},1000)"],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    await new Promise<void>((resolve) => child.stdout.once("data", () => resolve()));
    await expect(stopValidatedProcess({ child, timeoutMs: 50 })).rejects.toThrow(
      "forced termination",
    );
    expect(child.signalCode).toBe("SIGKILL");
  });
});
