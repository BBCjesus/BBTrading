import { useSyncExternalStore } from "react";
import { chatSyncOf, dropChat, loadChat, persistChat, sessionId, type AiMsg } from "../../../core/ai/useAiChat";
import { sendInvestmentAi } from "./investmentAi";
import { ApiError } from "./backend";

const prefix = "news-ai-search-";
type SearchChat = { messages: AiMsg[]; session?: string; request?: AbortController; requestStartedAt?: number; error?: string; failure?: { code: string; status: number }; warning?: string };
const chats = new Map<string, SearchChat>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function read(id: string) {
  let chat = chats.get(id);
  if (!chat) {
    chat = { messages: loadChat(prefix + id) };
    chats.set(id, chat);
  }
  return chat;
}

function write(id: string, chat: SearchChat) {
  chats.set(id, chat);
  listeners.forEach(listener => listener());
}

export function useNewsSearchChat(id: string) {
  return useSyncExternalStore(subscribe, () => read(id));
}

export async function submitNewsSearch(id: string, text: string, decorate?: (text: string) => string) {
  const before = read(id);
  const question = text.trim();
  if (!question || before.request) return;
  const request = new AbortController();
  const session = before.session ?? sessionId("news-search:" + id + ":" + crypto.randomUUID(), 0);
  const sync = chatSyncOf(prefix + id, before.messages);
  const createdAt = Date.now();
  const messages: AiMsg[] = [...before.messages, { role: "user", content: question, createdAt, executionMode: "agent" }];
  write(id, { ...before, messages: [...messages, { role: "assistant", content: "", partial: true }], request, requestStartedAt: createdAt, error: undefined, failure: undefined });
  try {
    const history = !before.session && before.messages.length
      ? before.messages.slice(-2).map(item => (item.role === "user" ? "用户：" : "AI：") + item.content.slice(0, 450)).join("\n")
      : "";
    const prompt = decorate ? decorate(question) : question;
    const reply = await sendInvestmentAi({
      message: prompt,
      session,
      signal: request.signal,
      executionMode: "agent",
    }, history ? "此前对话摘录：\n" + history : undefined);
    if (chats.get(id)?.request !== request) return;
    if (!reply.trim()) throw new Error("模型没有返回内容，请重试。");
    const complete: AiMsg[] = [...messages, { role: "assistant", content: reply }];
    const saved = persistChat(prefix + id, sync, complete);
    write(id, { messages: saved.msgs, session,
      warning: saved.saved ? undefined : "浏览器未能保存这轮对话，请复制重要内容。" });
  } catch (cause) {
    if (chats.get(id)?.request !== request) return;
    const failure = cause instanceof ApiError ? { code: /^[a-z][a-z0-9_]{0,63}$/.test(cause.code) ? cause.code : "request_failed", status: cause.status } : undefined;
    write(id, { ...before, error: cause instanceof Error ? cause.message : "搜索失败，请重试。", failure });
  }
}

export function stopNewsSearch(id: string) {
  const chat = chats.get(id);
  if (!chat?.request || chat.request.signal.aborted) return;
  chat.request.abort();
  write(id, { messages: chat.messages.slice(0, -2), warning: chat.warning });
}

export function removeNewsSearch(id: string) {
  chats.get(id)?.request?.abort();
  chats.delete(id);
  dropChat(prefix + id);
}
