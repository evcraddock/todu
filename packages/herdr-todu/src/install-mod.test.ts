import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, it } from "vitest";

const helper = fileURLToPath(new URL("../dist/index.js", import.meta.url));
let home: string;
let target: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "herdr npm "));
  target = join(home, "mods/herdr-todu");
});
afterEach(() => rmSync(home, { recursive: true, force: true }));
function install() {
  return execFileSync(process.execPath, [helper, "install-mod"], {
    cwd: home,
    env: { ...process.env, HERDR_APP_HOME: home },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

it("installs the bundled view with the actual npm helper and refreshes only managed files", () => {
  expect(JSON.parse(install())).toEqual({ installed: target });
  expect(JSON.parse(readFileSync(join(target, "mod.json"), "utf8")).focusable).toBe(true);
  expect(readFileSync(join(target, "runtime.js"), "utf8")).toContain(
    JSON.stringify({ node: process.execPath, helper }),
  );
  writeFileSync(join(target, "personal.txt"), "keep");
  writeFileSync(join(target, "main.js"), "old version");
  install();
  expect(readFileSync(join(target, "main.js"), "utf8")).toBe(
    readFileSync(new URL("../mod/main.js", import.meta.url), "utf8"),
  );
  expect(readFileSync(join(target, "personal.txt"), "utf8")).toBe("keep");
});

it("leaves manual installs and linked directories alone", () => {
  mkdirSync(target, { recursive: true });
  writeFileSync(join(target, "main.js"), "manual");
  expect(install).toThrow(/unmanaged mod/);
  expect(readFileSync(join(target, "main.js"), "utf8")).toBe("manual");
  rmSync(target, { recursive: true });
  symlinkSync(home, target, "dir");
  expect(install).toThrow(/unmanaged mod/);
  expect(existsSync(join(home, "main.js"))).toBe(false);
});
