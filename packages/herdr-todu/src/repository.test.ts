import { describe, expect, it } from "vitest";
import { normalizeRemote, selectRemote } from "./repository.js";

describe("repository binding resolution", () => {
  it("prefers origin or the only remote", () => {
    expect(selectRemote(["upstream", "origin"])).toBe("origin");
    expect(selectRemote(["fork"])).toBe("fork");
    expect(() => selectRemote([])).toThrow("no Git remotes");
    expect(() => selectRemote(["one", "two"])).toThrow("Multiple");
  });
  it.each([
    ["git@github.com:example/project.git", "github"],
    ["ssh://git@github.com/example/project.git", "github"],
    ["git@forge.example:/example/project.git", "forgejo"],
    ["https://forge.example/example/project.git/", "forgejo"],
  ])("normalizes %s", (url, provider) => {
    expect(normalizeRemote(url)).toEqual({ provider, targetRef: "example/project" });
  });
  it("does not match unsupported local paths", () => {
    expect(() => normalizeRemote("file:///tmp/example/project")).toThrow("Unsupported");
  });
});
