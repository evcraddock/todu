import { expect, it } from "vitest";
import { panelContext } from "../mod/context.js";

it("retains the source terminal when focus moves to the panel, not the space folder", () => {
  const term = { tab: "tab", terminal: "remote/t1", cwd: "/repo", pane: "p1" };
  const other = { ...term, terminal: "remote/t2", cwd: "/other" };
  const space = { folder: "/home", machine: "remote" };
  const source = panelContext(term, [other, term], space, null);
  expect(source).toEqual({ tab: "tab", terminal: "remote/t1", cwd: "/repo", on: "remote" });
  const panel = { ...term, terminal: null, cwd: null };
  expect(panelContext(panel, [other, term], space, source)).toEqual(source);
  expect(panelContext(panel, [other, term], space, null)).toBeNull();
  expect(panelContext(panel, [other], space, source)).toBeNull();
  expect(panelContext({ ...panel, tab: "new" }, [other, term], space, source)).toBeNull();
});
