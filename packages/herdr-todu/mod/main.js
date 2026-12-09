import { View, div } from "gpui-kit";
import { h_flex, ScrollHandle, TextView, v_flex } from "gpui-base";
import { checking, exec, focused, nextCommand, panes, run, spaces, theme } from "herdr";
import { panelContext } from "./context.js";
import { localRuntime } from "./runtime.js";

function runHelper(args, {cwd, on}) {
  if (on == null && localRuntime) return exec(localRuntime.node, [localRuntime.helper, ...args], {cwd, on});
  return exec("herdr-todu", args, {cwd, on});
}

function button(id, label, click) {
  return div().id(id).p(6).rounded(5).cursor_pointer().hover(s => s.bg(theme().hover))
    .on_click((_event, cx) => click(cx)).child(label);
}

function statusLabel(status) {
  return { inprogress: "In progress", active: "Active", waiting: "Waiting", done: "Done", canceled: "Canceled" }[status] ?? status;
}

function taskMeta(id, task) {
  return div().text_size(12).text_color(theme().muted)
    .child([id, statusLabel(task.status), task.priority && `${task.priority} priority`].filter(Boolean).join("  ·  "));
}

const DEFAULT_FILTERS = { status: "open", priority: "any" };
const FILTER_LABELS = {
  status: { open: "Open", all: "All statuses", active: "Active", inprogress: "In progress", waiting: "Waiting", done: "Done", canceled: "Canceled" },
  priority: { any: "Any", high: "High", medium: "Medium", low: "Low" },
};

function listArgs({ status, priority }) {
  return ["tasks", ...(status === "open" ? [] : ["--status", status]), ...(priority === "any" ? [] : ["--priority", priority])];
}

function filterBar(filters, expanded, highlighted, toggle, select, reset) {
  const t = theme();
  const controls = h_flex().flex_wrap().items_center().gap(6);
  for (const [key, label] of [["status", "Status"], ["priority", "Priority"]]) {
    const value = FILTER_LABELS[key][filters[key]];
    controls.child(button(`filter-${key}`, `${label}: ${value} ▾`, cx => toggle(key, cx))
      .bg(filters[key] !== DEFAULT_FILTERS[key] || expanded === key ? t.selected : t.surface)
      .accessibility_label(`Filter by ${label.toLowerCase()}: ${value}`));
  }
  if (filters.status !== "open" || filters.priority !== "any") {
    controls.child(button("filter-reset", "Reset", reset).text_color(t.muted));
  }
  const bar = v_flex().gap(4).child(controls);
  if (expanded) {
    const choices = h_flex().flex_wrap().gap(4);
    for (const [value, label] of Object.entries(FILTER_LABELS[expanded])) {
      const selected = value === filters[expanded];
      choices.child(button(`choose-${expanded}-${value}`, selected ? `✓ ${label}` : label,
        cx => select({ ...filters, [expanded]: value }, cx)).when(value === highlighted, el => el.bg(t.selected)));
    }
    bar.child(choices);
  }
  return bar;
}

function editValues(field, data) {
  return field === "status" ? data?.statusChoices ?? [] : field === "priority" ? ["high", "medium", "low"] : [];
}

function projectPane(tab) {
  const matches = panes().filter(p => p.tab === tab && p.mod === "herdr-todu");
  return matches.length === 1 ? matches[0] : null;
}

function setProjectTitle(tab, name) {
  if (checking() || !name || !tab || focused()?.tab !== tab) return;
  const pane = projectPane(tab);
  if (pane && pane.name !== name) run("pane.rename", { pane: pane.pane, name });
}

function markdownBody(id, text, approval) {
  if (approval === "pendingApproval") return div().child(text);
  return TextView.markdown(id, text).raw_html(false).selectable(true).scrollable(false).w_full().flex_none();
}

function taskRow(task, click) {
  return v_flex().id(task.id).gap(2).px(6).py(4).rounded(5)
    .cursor_pointer().hover(s => s.bg(theme().hover)).on_click((_event, cx) => click(cx))
    .child(div().font_medium().child(task.title))
    .child(taskMeta(task.id, task));
}

export default class ToduPanel extends View {
  init(_props, cx) {
    this.focusHandle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    this.projects = new Map();
    this.cursors = new Map();
    this.picking = false;
    if (!checking()) cx.spawn(async () => {
      while (!this.closed) {
        const command = await nextCommand();
        if (!this.closed && command === "focus") this.focusHandle.focus();
      }
    });
    this.key = undefined;
    this.generation = 0;
    this.sources = new Map();
    this.filters = new Map();
    this.expandedFilter = null;
    this.selected = new Map();
  }

  load(cx, taskId) {
    const generation = ++this.generation;
    const location = this.location;
    this.data = null;
    this.error = null;
    this.taskId = taskId;
    this.editor = null;
    this.editError = null;
    this.markerY = 0;
    if (!location || checking()) return;
    const scope = this.scopeKey();
    if (!this.picking) {
      if (taskId) this.selected.set(scope, taskId);
      else this.selected.delete(scope);
    }
    const args = this.picking ? ["projects"] : taskId ? ["detail", taskId] : listArgs(this.filters.get(scope) ?? DEFAULT_FILTERS);
    if (!this.picking && this.projects.has(this.key)) args.push("--project", this.projects.get(this.key));
    cx.spawn(async cx => {
      try {
        const r = await runHelper(args, location);
        if (generation !== this.generation) return;
        if (r.code !== 0) throw new Error(r.stderr.trim() || "Cannot read Todu data.");
        this.data = JSON.parse(r.stdout);
        setProjectTitle(location.tab, this.picking ? "Projects" : this.data.project);
        this.reveal = true;
      } catch (error) {
        if (generation === this.generation) {
          this.error = String(error);
          setProjectTitle(location.tab, "Todu tasks");
        }
      } finally { if (generation === this.generation) cx.notify(); }
    });
  }

  scopeKey() { return JSON.stringify([this.key, this.projects.get(this.key)]); }

  startEdit(field, cx) {
    if (this.saving || !this.data?.projectId || this.editError) return;
    this.editor = {field, index: Math.max(0, editValues(field, this.data).indexOf(this.data[field]))};
    cx.notify();
  }

  saveEdit(field, value, cx) {
    if (this.saving || this.editError || !this.data?.projectId || !this.taskId || !editValues(field, this.data).includes(value)) return;
    this.editor = null;
    if (value === this.data[field]) { cx.notify(); return; }
    const generation = this.generation, task = this.taskId, {cwd, on} = this.location;
    const args = ["update", task, "--project", this.data.projectId, `--${field}`, value];
    this.saving = true;
    cx.notify();
    cx.spawn(async cx => {
      try {
        const r = await runHelper(args, {cwd, on});
        if (r.code !== 0) throw new Error(r.stderr.trim() || "Task update failed.");
        const updated = JSON.parse(r.stdout);
        if (updated.id !== task || updated[field] !== value) throw new Error("The update was not confirmed.");
        if (generation === this.generation) Object.assign(this.data, {status: updated.status, statusChoices: updated.statusChoices, priority: updated.priority});
      } catch (error) {
        if (generation === this.generation) this.editError = `${error} Refresh to check the task before editing again.`;
      } finally { this.saving = false; if (!this.closed) cx.notify(); }
    });
  }

  scrollDetail(key, markerIndex) {
    const h = this.scroll.viewport_size().height, y = this.scroll.offset().y;
    const max = Math.max(0, this.scroll.content_size().height - h);
    const dest = ({j:y+40, down:y+40, k:y-40, up:y-40, pagedown:y+h, pageup:y-h, g:0, G:max, "shift-g":max})[key];
    if (dest === undefined) return false;
    const target = Math.max(0, Math.min(max, dest));
    if (h && target !== y) {
      // Reveal a point inside long Markdown blocks, not just the next whole block.
      this.markerY = target > y ? target + h - 1 : target;
      this.scroll.scroll_to_item(markerIndex);
    }
    return true;
  }

  close() {
    this.closed = true;
    ++this.generation;
    this.scroll.release();
    this.focusHandle.release();
  }

  render(cx) {
    const f = focused();
    const location = panelContext(f, panes(), spaces().find(s => s.id === f?.space), this.sources.get(f?.tab));
    if (location) this.sources.set(location.tab, location);
    const key = JSON.stringify(location && [location.on, location.tab, location.cwd]);
    if (key !== this.key) {
      this.location = location;
      this.key = key;
      this.expandedFilter = null;
      this.picking = false;
      if (!location) setProjectTitle(f?.tab, "Todu tasks");
      this.load(cx, this.selected.get(this.scopeKey()));
    }
    const action = (c, id) => { this.expandedFilter = null; this.load(c, id); c.notify(); };
    const refresh = c => { if (!this.saving) action(c, this.taskId); };
    const scope = this.scopeKey();
    const cursorKey = this.picking ? `projects:${key}` : scope;
    const filters = this.filters.get(scope) ?? DEFAULT_FILTERS;
    const select = (next, c) => { this.cursors.delete(scope); this.filters.set(scope, next); action(c); };
    const picker = c => { this.picking = !this.picking; action(c, this.picking ? undefined : this.selected.get(scope)); };
    const toggle = (kind, c) => {
      this.expandedFilter = this.expandedFilter === kind ? null : kind;
      this.filterChoice = filters[kind];
      c.notify();
    };
    const data = this.data;
    const section = this.picking ? "Projects" : this.taskId ? "Task details" : (data?.tasks ? `Tasks (${data.tasks.length})` : "Tasks");
    const items = this.picking && data ? [{id: null, name: "↩ Follow current folder"}, ...data.projects] : data?.tasks ?? [];
    let cursor = Math.min(this.cursors.get(cursorKey) ?? 0, Math.max(0, items.length - 1));
    const open = (i, c) => {
      const item = items[i];
      if (!item) return;
      this.cursors.set(cursorKey, i);
      if (this.picking) {
        this.picking = false;
        if (item.id) this.projects.set(key, item.id); else this.projects.delete(key);
        action(c);
      } else action(c, item.id);
    };
    const heading = data?.project && !projectPane(f?.tab) ? `${data.project} · ${section}` : section;
    const rows = [];
    if (!location || this.error || !data) {
      rows.push(div().child(!location ? "Focus a terminal in the project folder." : this.error || "Loading…"));
    } else if (this.picking) {
      items.forEach((p, i) => rows.push(button(`project-${p.id ?? "folder"}`, p.label ?? p.name, c => open(i, c))
        .when(i === cursor, el => el.bg(theme().selected))));
    } else if (this.taskId) {
      rows.push(div().font_semibold().child(data.title), div().text_color(theme().muted).child(this.taskId));
      rows.push(h_flex().flex_wrap().gap(6)
        .child(button("edit-status", `Status: ${statusLabel(data.status)} ▾`, c => this.startEdit("status", c)).bg(theme().surface))
        .child(button("edit-priority", `Priority: ${data.priority} ▾`, c => this.startEdit("priority", c)).bg(theme().surface)));
      if (this.saving || this.editError) rows.push(div().child(this.editError || "Saving…"));
      if (data.approval === "pendingApproval") rows.push(div().child("Imported description · pending approval"));
      rows.push(data.description
        ? markdownBody(`description-${this.taskId}`, data.description, data.approval)
        : div().text_color(theme().muted).child("No description"));
      rows.push(div().font_semibold().child(`Comments (${data.comments.length})`));
      for (const [index, c] of data.comments.entries()) {
        rows.push(div().text_color(theme().muted).child(`${c.author} · ${c.createdAt}${c.approval === "pendingApproval" ? " · pending approval" : ""}`),
          markdownBody(`comment-${this.taskId}-${c.id ?? index}`, c.content, c.approval));
      }
    } else {
      if (!data.tasks.length) rows.push(div().child("No tasks match these filters."));
      items.forEach((task, i) => rows.push(taskRow(task, c => open(i, c))
        .when(i === cursor, el => el.bg(theme().selected))));
    }
    if (this.taskId && data) rows.push(div().absolute().top(this.markerY).left(0).w(1).h(1));
    if (this.reveal) {
      this.scroll.scroll_to_item(this.taskId ? 0 : cursor);
      this.reveal = false;
    }
    const onKey = (e, c) => {
      if (!location || e.modifiers?.platform || e.modifiers?.control || e.modifiers?.alt) return;
      const k = e.key_char?.trim() || e.keystroke;
      const matches = (...keys) => keys.includes(k) || keys.includes(e.keystroke);
      if (this.taskId && this.saving) return;
      if (this.editor) {
        const ed = this.editor, values = editValues(ed.field, data);
        if (matches("escape", "h", "left")) this.editor = null;
        else if (matches("j", "down")) ed.index = Math.min(values.length - 1, ed.index + 1);
        else if (matches("k", "up")) ed.index = Math.max(0, ed.index - 1);
        else if (matches("enter")) this.saveEdit(ed.field, values[ed.index], c);
        else return;
      } else if (matches("P", "shift-p")) {
        picker(c);
      } else if (!this.picking && matches("s", "p")) {
        const field = matches("s") ? "status" : "priority";
        if (this.taskId) this.startEdit(field, c);
        else toggle(field, c);
      } else if (this.taskId && data && this.scrollDetail(k, rows.length - 1)) {
        // The scroll request takes effect on the next render.
      } else if (this.expandedFilter) {
        const field = this.expandedFilter;
        const values = Object.keys(FILTER_LABELS[field]);
        const index = values.indexOf(this.filterChoice);
        if (matches("escape", "h")) this.expandedFilter = null;
        else if (matches("j", "down", "right")) this.filterChoice = values[Math.min(index + 1, values.length - 1)];
        else if (matches("k", "up", "left")) this.filterChoice = values[Math.max(index - 1, 0)];
        else if (matches("enter")) select({ ...filters, [field]: this.filterChoice }, c);
        else return;
      } else if (matches("r") && !e.modifiers?.shift) {
        refresh(c);
      } else if (matches("h", "left", "escape")) {
        if (this.taskId) action(c); else picker(c);
      } else if (items.length && matches("j", "down", "k", "up", "g", "G", "shift-g")) {
        cursor = matches("G", "shift-g") ? items.length - 1 : matches("g") ? 0 : Math.max(0, Math.min(items.length - 1, cursor + (matches("j", "down") ? 1 : -1)));
        this.cursors.set(cursorKey, cursor);
        this.scroll.scroll_to_item(cursor);
      } else if (items.length && matches("l", "right", "enter")) open(cursor, c);
      else return;
      c.stop_propagation(); c.notify();
    };
    return v_flex().id("todu-panel").track_focus(this.focusHandle)
      .on_mouse_down("left", () => this.focusHandle.focus()).on_key_down(onKey)
      .size_full().min_h(0).p(8).gap(6).text_size(13).text_color(theme().foreground)
      .child(h_flex().items_center().gap(8).pb(6).border_b(1).border_color(theme().border)
        .child(div().flex_1().min_w(0).font_semibold().child(heading))
        .when(Boolean(location) && !this.saving, el => el.child(button("todu-projects", this.picking ? "← Back" : "Projects", picker)))
        .when(Boolean(this.taskId) && !this.saving, el => el.child(button("todu-back", "← Tasks", c => action(c))))
        .when(Boolean(location) && !this.saving, el => el.child(button("todu-refresh", "Refresh (r)", refresh))))
      .when(Boolean(location) && !this.taskId && !this.picking, el => el.child(filterBar(filters, this.expandedFilter, this.filterChoice, toggle, select, c => select(DEFAULT_FILTERS, c))))
      .when(Boolean(this.editor), el => {
        const {field, index} = this.editor;
        const choices = h_flex().flex_wrap().gap(4);
        editValues(field, data).forEach((value, i) => choices.child(button(`set-${field}-${value}`,
          `${data[field] === value ? "✓ " : ""}${FILTER_LABELS[field][value]}`, c => this.saveEdit(field, value, c))
          .when(index === i, row => row.bg(theme().selected))));
        return el.child(v_flex().gap(2).child(`Set ${field} · click or press Enter to save`).child(choices));
      })
      .child(v_flex().id("todu-content").relative().track_scroll(this.scroll).flex_1().min_h(0).overflow_y_scrollbar().gap(8).children(rows))
      .child(div().flex_none().text_size(11).text_color(theme().muted).child(this.editor ? "j/k choose   ·   Enter save   ·   Esc cancel" : this.expandedFilter ? "j/k choose   ·   Enter apply filter   ·   Esc cancel" : this.taskId ? "j/k scroll   ·   s status   ·   p priority   ·   P projects   ·   h back" : this.picking ? "j/k move   ·   l open   ·   h back" : "j/k move   ·   l open   ·   s filter status   ·   p filter priority   ·   P projects"));
  }
}
