import { type ReactNode, useEffect, useState } from "react";
import { Icon } from "./Icon.js";

export function StatusBar(): ReactNode {
  const [model, setModel] = useState<string | null>(null);
  useEffect(() => {
    let acceptInitialLabel = true;
    const unsubscribe = window.todu.agent.onModelChanged((label) => {
      acceptInitialLabel = false;
      setModel(label);
    });
    void window.todu.agent
      .modelLabel()
      .then((label) => {
        if (acceptInitialLabel) setModel(label);
      })
      .catch(() => {});
    return () => {
      acceptInitialLabel = false;
      unsubscribe();
    };
  }, []);

  return (
    <footer className="status-bar">
      <span className="status-indicator">
        <Icon name="local" size={14} /> Local
      </span>
      {model && (
        <span className="status-model" title={model}>
          {model}
        </span>
      )}
    </footer>
  );
}
