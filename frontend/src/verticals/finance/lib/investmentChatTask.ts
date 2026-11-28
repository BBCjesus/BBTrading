import type { AiMsg, AiSend } from "../../../core/ai/useAiChat.ts";

export function createInvestmentChatTask(initial: AiMsg[], save: (messages: AiMsg[]) => Promise<void>) {
  const interrupted = "上次请求未留下完整回复，可能因页面切换、刷新或应用关闭而中断，请重新提问。";
  const recovered: AiMsg[] = initial.map(message => message.partial || (message.role === "assistant" && !message.content.trim())
    ? { ...message, partial: undefined, content: interrupted } : message);
  if (recovered.at(-1)?.role === "user") recovered.push({ role: "assistant", content: interrupted });
  let state = { msgs: recovered, loading: false, err: null as string | null };
  let controller: AbortController | undefined;
  let writes = Promise.resolve();
  const listeners = new Set<() => void>();
  function publish(msgs: AiMsg[], loading = state.loading, err: string | null = null) {
    state = { msgs, loading, err };
    listeners.forEach(listener => listener());
    writes = writes.catch(() => {}).then(() => save(msgs)).catch(() => {
      state = { ...state, err: "聊天保存失败，请复制重要内容后重试。" };
      listeners.forEach(listener => listener());
    });
  }
  return {
    snapshot: () => state,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    async submit(text: string, session: string, send: AiSend, executionMode?: "direct" | "agent") {
      if (controller || !text.trim()) return;
      const ac = new AbortController(); controller = ac;
      const createdAt = Date.now();
      const before = state.msgs;
      const question: AiMsg = { role: "user", content: text.trim(), createdAt, executionMode };
      publish([...before, question, { role: "assistant", content: "", partial: true, createdAt }], true);
      try {
        const reply = await send({ message: text.trim(), session, signal: ac.signal, executionMode });
        if (controller !== ac) return;
        if (!reply.trim()) throw new Error("模型没有返回内容（空回答）");
        publish([...before, question, { role: "assistant", content: reply, createdAt }], false);
      } catch (error) {
        if (controller !== ac) return;
        const message = error instanceof Error ? error.message : "请求失败";
        const busy = typeof error === "object" && error !== null && "code" in error && error.code === "chat_busy";
        const content = busy ? "后端报告上一轮仍在处理，本次没有启动新的检索。请等待上一轮完成，不必连续重复发送。"
          : "本轮未完成：" + message + "。可重新发送问题。";
        publish([...before, question, { role: "assistant", content, createdAt }], false, busy ? null : message);
      } finally { if (controller === ac) controller = undefined; }
    },
    abort() {
      if (!controller) return;
      const ac = controller; controller = undefined; ac.abort();
      publish(state.msgs.map(message => message.partial ? { ...message, partial: undefined, content: "本轮已停止，可重新发送问题。" } : message), false);
    },
    removeTurn(index: number) {
      if (controller || state.msgs[index]?.role !== "user") return;
      publish([...state.msgs.slice(0, index), ...state.msgs.slice(index + 2)]);
    },
  };
}
