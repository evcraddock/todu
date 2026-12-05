import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);

export function selectRemote(names: string[]) {
  if (names.includes("origin")) return "origin";
  if (names.length === 1) return names[0];
  throw new Error(
    names.length
      ? "Multiple Git remotes and no origin. Cannot select a project."
      : "This repository has no Git remotes.",
  );
}

export function normalizeRemote(raw: string) {
  const match = /^(?:git@([^:/]+):|ssh:\/\/git@([^/]+)\/|https?:\/\/([^/]+)\/)(.+?)\/?$/.exec(raw);
  if (!match) throw new Error("Unsupported Git remote format.");
  const host = (match[1] ?? match[2] ?? match[3]).split("@").pop()?.toLowerCase();
  const targetRef = match[4].replace(/^\/+|\/+$/g, "").replace(/\.git$/, "");
  if (!host || !targetRef.includes("/")) throw new Error("Unsupported Git remote format.");
  return { provider: host === "github.com" ? "github" : "forgejo", targetRef };
}

export async function repositoryAt(cwd: string) {
  const git = async (...args: string[]) =>
    (await exec("git", ["-C", cwd, ...args], { timeout: 5000 })).stdout.trim();
  try {
    await git("rev-parse", "--show-toplevel");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      throw new Error("Git is not installed.");
    throw new Error("Cannot find a Git working tree in the focused folder.");
  }
  const name = selectRemote((await git("remote")).split(/\r?\n/).filter(Boolean));
  return normalizeRemote(await git("remote", "get-url", "--", name));
}
