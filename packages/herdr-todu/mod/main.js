import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, exec, focused, panes, spaces, theme } from "herdr";
import { panelContext } from "./context.js";

function button(id, label, click) {
  return div().id(id).p(6).rounded(5).cursor_pointer().hover(s => s.bg(theme().hover))
    .on_click((_event, cx) => click(cx)).child(label);
}

export default class ToduPanel extends View {
  init() {
    this.key = undefined;
    this.generation = 0;
    this.sources = new Map();
    this.selected = new Map();
  }

  load(cx, taskId) {
    const generation = ++this.generation;
    const location = this.location;
    this.data = null;
    this.error = null;
    this.taskId = taskId;
    if (!location || checking()) return;
    if (taskId) this.selected.set(this.key, taskId);
    else this.selected.delete(this.key);
    cx.spawn(async cx => {
      try {
        const args = taskId ? ["detail", taskId] : ["tasks"];
        const r = await exec("herdr-todu", args, { cwd: location.cwd, on: location.on });
        if (generation !== this.generation) return;
        if (r.code !== 0) throw new Error(r.stderr.trim() || "Cannot read Todu data.");
        this.data = JSON.parse(r.stdout);
      } catch (error) {
        if (generation === this.generation) this.error = String(error);
      } finally { if (generation === this.generation) cx.notify(); }
    });
  }

  close() { ++this.generation; }

  render(cx) {
    const f = focused();
    const location = panelContext(f, panes(), spaces().find(s => s.id === f?.space), this.sources.get(f?.tab));
    if (location) this.sources.set(location.tab, location);
    const key = JSON.stringify(location && [location.on, location.tab, location.cwd]);
    if (key !== this.key) {
      this.location = location;
      this.key = key;
      this.load(cx, this.selected.get(key));
    }
    const action = (c, id) => { this.load(c, id); c.notify(); };
    const data = this.data;
    const rows = [];
    if (!location || this.error || !data) {
      rows.push(div().child(!location ? "Focus a terminal in the project folder." : this.error || "Loading…"));
    } else if (this.taskId) {
      rows.push(div().font_semibold().child(data.title), div().child(data.status));
      if (data.approval === "pendingApproval") rows.push(div().child("Imported description · pending approval"));
      rows.push(div().child(data.description || "No description"), div().font_semibold().child(`Comments (${data.comments.length})`));
      for (const c of data.comments) {
        rows.push(div().text_color(theme().muted).child(`${c.author} · ${c.createdAt}${c.approval === "pendingApproval" ? " · pending approval" : ""}`), div().child(c.content));
      }
    } else {
      rows.push(div().font_semibold().child(data.project));
      if (!data.tasks.length) rows.push(div().child("No open tasks"));
      for (const task of data.tasks) rows.push(button(task.id, `${task.title} · ${task.status}`, c => action(c, task.id)));
    }
    return v_flex().size_full().min_h(0).p(8).gap(6).text_size(13).text_color(theme().foreground)
      .child(h_flex().items_center().gap(6).child(div().font_semibold().child("Todu"))
        .when(Boolean(this.taskId), el => el.child(button("todu-back", "← Tasks", c => action(c))))
        .when(Boolean(location), el => el.child(button("todu-refresh", "Refresh", c => action(c, this.taskId)))))
      .child(v_flex().id("todu-content").flex_1().min_h(0).overflow_y_scrollbar().gap(8).children(rows));
  }
}
