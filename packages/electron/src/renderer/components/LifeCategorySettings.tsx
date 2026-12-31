import { DEFAULT_LIFE_CATEGORIES, parseLifeCategories } from "@todu/core/browser";
import { useState } from "react";
import { readLifeCategories, saveLifeCategories } from "../lib/quarter-workspace.js";

export function LifeCategorySettings() {
  const [categories, setCategories] = useState(readLifeCategories);
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  function update(next: typeof categories) {
    setCategories(next);
    setMessage(undefined);
  }

  function move(index: number, offset: number) {
    const next = categories.slice();
    const target = index + offset;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    update(next);
  }

  return (
    <form
      className="settings-section"
      aria-label="Life categories"
      onSubmit={(event) => {
        event.preventDefault();
        const normalized = parseLifeCategories(categories);
        if (!normalized) {
          setMessage({ text: "Give every category a unique name (1–60 characters).", error: true });
        } else if (!saveLifeCategories(normalized)) {
          setMessage({ text: "Couldn’t save your categories. Try again.", error: true });
        } else {
          update(normalized);
          setMessage({ text: "Life categories saved." });
        }
      }}
    >
      <h3 className="section-title">Life categories</h3>
      <p className="settings-hint">
        Choose the categories and their order for weekly and quarterly planning. Quarterly drafts
        follow these settings until you finish the plan. After that, you can edit goals but can’t
        add or remove categories from that plan.
      </p>
      <ol className="life-category-list">
        {categories.map((category, index) => (
          <li key={category.id}>
            <input
              className="input"
              aria-label={`Category ${index + 1}`}
              value={category.name}
              placeholder="New category"
              maxLength={60}
              onChange={(event) =>
                update(
                  categories.map((item) =>
                    item.id === category.id ? { ...item, name: event.target.value } : item,
                  ),
                )
              }
            />
            <button
              type="button"
              className="btn btn-secondary"
              disabled={index === 0}
              onClick={() => move(index, -1)}
              aria-label={`Move category ${index + 1} up`}
            >
              ↑
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={index === categories.length - 1}
              onClick={() => move(index, 1)}
              aria-label={`Move category ${index + 1} down`}
            >
              ↓
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={categories.length === 1}
              onClick={() => update(categories.filter(({ id }) => id !== category.id))}
              aria-label={`Remove category ${index + 1}`}
            >
              Remove
            </button>
          </li>
        ))}
      </ol>
      <div className="settings-actions">
        <button
          type="button"
          className="btn btn-secondary"
          disabled={categories.length >= 24}
          onClick={() => update([...categories, { id: `life-${crypto.randomUUID()}`, name: "" }])}
        >
          Add category
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => update([...DEFAULT_LIFE_CATEGORIES])}
        >
          Restore defaults
        </button>
        <button type="submit" className="btn btn-primary">
          Save categories
        </button>
      </div>
      {message && (
        <p className="settings-message" role={message.error ? "alert" : "status"}>
          {message.text}
        </p>
      )}
    </form>
  );
}
