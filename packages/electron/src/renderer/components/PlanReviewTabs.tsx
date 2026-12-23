type PlanReviewView = "plan" | "review";

export function PlanReviewTabs({
  label,
  value,
  onChange,
}: {
  label: string;
  value: PlanReviewView;
  onChange: (value: PlanReviewView) => void;
}) {
  return (
    <div className="tab-bar quarter-page-switch" role="group" aria-label={label}>
      {(["plan", "review"] as const).map((view) => (
        <button
          key={view}
          type="button"
          className={`tab-bar-item${value === view ? " tab-bar-item-active" : ""}`}
          aria-pressed={value === view}
          onClick={() => onChange(view)}
        >
          {view === "plan" ? "Plan" : "Review"}
        </button>
      ))}
    </div>
  );
}
