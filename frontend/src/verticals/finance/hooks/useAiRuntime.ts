import { useEffect, useState } from "react";

import { AI_RUNTIME_CHANGED, LLM_KEY, readAiRuntime } from "@/lib/llmStore";

export function useAiRuntime(key = LLM_KEY) {
  const [runtime, setRuntime] = useState(() => readAiRuntime(key));
  useEffect(() => {
    const refresh = () => setRuntime(readAiRuntime(key));
    const storage = (event: StorageEvent) => { if (event.key === key || event.key === null) refresh(); };
    globalThis.addEventListener(AI_RUNTIME_CHANGED, refresh);
    globalThis.addEventListener("storage", storage);
    return () => {
      globalThis.removeEventListener(AI_RUNTIME_CHANGED, refresh);
      globalThis.removeEventListener("storage", storage);
    };
  }, [key]);
  return runtime;
}
