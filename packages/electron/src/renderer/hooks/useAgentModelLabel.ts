import { useEffect, useState } from "react";

export function useAgentModelLabel(): string | null {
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

  return model;
}
