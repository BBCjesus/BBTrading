import { useSyncExternalStore } from "react";
import { loadChat, sessionId, type AiMsg, type AiSend } from "../../../core/ai/useAiChat";
import { openDecisions, type Decision } from "../lib/decisionWorkspace";
import { createInvestmentChatTask } from "../lib/investmentChatTask";

const tasks = new Map<string, ReturnType<typeof createInvestmentChatTask>>();
if (typeof window !== "undefined") window.addEventListener("beforeunload", event => {
  if ([...tasks.values()].some(task => task.snapshot().loading)) { event.preventDefault(); event.returnValue = ""; }
});
export function investmentMessages(id: string) { return tasks.get(id)?.snapshot().msgs; }

async function saveMessages(id: string, aiMessages: AiMsg[]) {
  const db = await openDecisions();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction("decisions", "readwrite");
      const store = transaction.objectStore("decisions");
      const request = store.get(id);
      request.onsuccess = () => {
        const decision = request.result as Decision | undefined;
        if (decision) store.put({ ...decision, aiMessages });
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally { db.close(); }
}

export function useInvestmentChat(id: string, send: AiSend, initial: AiMsg[]) {
  const key = "investment-decision-" + id;
  let task = tasks.get(id);
  if (!task) {
    task = createInvestmentChatTask(initial.length ? initial : loadChat(key), messages => saveMessages(id, messages));
    tasks.set(id, task);
  }
  const current = task;
  const state = useSyncExternalStore(current.subscribe, current.snapshot, current.snapshot);
  return { ...state, info: state.loading ? "正在处理，切换决策卡或页面后仍会继续；刷新或关闭应用会中断。" : null,
    submit: (text: string, _decorate?: unknown, mode?: "direct" | "agent") => current.submit(text, sessionId(key, 0), send, mode),
    abort: current.abort, removeTurn: current.removeTurn };
}
