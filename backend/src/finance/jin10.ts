import {createHash} from "node:crypto";
import {readFileSync, writeFileSync, renameSync} from "node:fs";
import path from "node:path";

type Kind = "flash" | "news";
const cache = new Map<Kind, Awaited<ReturnType<typeof fetchPage>>>();
const pending = new Map<Kind, ReturnType<typeof fetchPage>>();
const lastAttempt = new Map<Kind, number>();

export function jin10Kind(value: unknown): Kind {
  if (value === "flash" || value === "news") return value;
  throw new Error("请选择金十快讯或资讯。");
}

async function fetchPage(kind: Kind, token: string, cursor?: string) {
  const headers = new Headers({
    Authorization: `Bearer ${token}`,
    Accept: "application/json, text/event-stream",
    "Content-Type": "application/json",
  });
  const signal = AbortSignal.timeout(18000);
  async function rpc(method: string, params: object, id?: number) {
    const response = await fetch("https://mcp.jin10.com/mcp", {
      method: "POST", headers, signal, redirect: "error",
      body: JSON.stringify({jsonrpc: "2.0", method, params, id}),
    });
    if (response.status === 401 || response.status === 403) {
      throw new Error("金十认证失败，请检查 Token。");
    }
    if (response.status === 429) throw new Error("金十已限制请求，请稍后再试。");
    if (!response.ok) throw new Error("金十接口暂不可用。");
    const session = response.headers.get("Mcp-Session-Id");
    if (session) headers.set("Mcp-Session-Id", session);
    if (id === undefined) {
      await response.body?.cancel();
      return;
    }
    if (response.headers.get("Content-Type")?.includes("application/json")) return response.json();
    const reader = response.body?.getReader();
    if (!reader) throw new Error("金十返回为空。");
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      while (true) {
        const {value, done} = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, {stream: true});
        if (buffer.length > 2_000_000) break;
        let newline: number;
        while ((newline = buffer.indexOf("\n")) !== -1) {
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          if (!line.startsWith("data:")) continue;
          const message = JSON.parse(line.slice(5));
          if (message.id === id) return message;
        }
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    throw new Error("金十响应格式异常。");
  }

  const init = await rpc("initialize", {
    protocolVersion: "2025-03-26", capabilities: {},
    clientInfo: {name: "BBTrading", version: "1"},
  }, 1);
  if (!init?.result?.protocolVersion) throw new Error("金十连接初始化失败。");
  headers.set("MCP-Protocol-Version", init.result.protocolVersion);
  await rpc("notifications/initialized", {});
  const call = await rpc("tools/call", {
    name: kind === "flash" ? "list_flash" : "list_news",
    arguments: cursor ? {cursor} : {},
  }, 2);
  const result = call?.result;
  const content = result?.content?.find((part: {type: string}) => part.type === "text");
  const payload = result?.structuredContent ?? (content ? JSON.parse(content.text) : null);
  if (result?.isError || payload?.status !== 200 || !Array.isArray(payload.data?.items)) {
    throw new Error("金十未返回有效列表，请检查账号权限或剩余额度。");
  }
  const clean = (value: unknown) => typeof value === "string" ? value.replace(/<[^>]*>/g, "").trim() : "";
  const seen = new Set<string>();
  const items = [];
  for (const row of payload.data.items.slice(0, 20)) {
    const body = clean(kind === "flash" ? row.content : row.introduction).slice(0, 1800);
    const title = clean(row.title) || body;
    if (!title) continue;
    const url = clean(row.url);
    const time = clean(row.time);
    const id = "jin10-" + createHash("sha256").update(`${kind}|${row.id || url || time + title}`).digest("hex").slice(0, 24);
    if (seen.has(id)) continue;
    seen.add(id);
    const important = /美联储|FOMC|非农|CPI|PCE|降息|加息|关税|制裁|停火|导弹|霍尔木兹|OPEC/i.test(title + " " + body);
    items.push({id, title: title.slice(0, 240), body, time, url, kind, important, source: "金十数据", symbol: ""});
  }
  items.sort((a, b) => Number(b.important) - Number(a.important) || b.time.localeCompare(a.time));
  const next = payload.data.next_cursor ?? payload.data.next_offset;
  const nextCursor = payload.data.has_more === true && (typeof next === "string" || typeof next === "number")
    ? String(next) : null;
  return {items, nextCursor, sources: [{source: "金十数据", ok: true, count: items.length}], fetched_at: Math.floor(Date.now() / 1000),
    note: "重要置顶按宏观与重大事件关键词筛选，同组按发布时间倒序。"};
}

export function cachedJin10(kind: Kind, dataRoot: string) {
  const existing = cache.get(kind);
  if (existing) return existing;
  try {
    const saved = JSON.parse(readFileSync(path.join(dataRoot, `jin10-cache-${kind}.json`), "utf8"));
    if (!Array.isArray(saved?.items) || !Array.isArray(saved?.sources)) return null;
    cache.set(kind, saved);
    return saved as Awaited<ReturnType<typeof fetchPage>>;
  } catch {
    return null;
  }
}

export async function refreshJin10(kind: Kind, dataRoot: string, older = false) {
  const existing = cachedJin10(kind, dataRoot);
  const cursor = older ? existing?.nextCursor : undefined;
  if (older && (!cursor || (existing?.items.length ?? 0) >= 1000)) {
    throw new Error("当前无法继续往前加载。旧缓存需要先获取最新一页以建立分页位置。");
  }
  let token = "";
  try { token = readFileSync(path.join(dataRoot, "jin10.token"), "utf8").trim(); } catch {}
  if (!/^sk-[A-Za-z0-9_-]{16,200}$/.test(token)) throw new Error("本机金十 Token 配置缺失或格式无效。");
  const running = pending.get(kind);
  if (running) throw new Error("当前分类正在获取，请等待完成。");
  if (Date.now() - (lastAttempt.get(kind) ?? 0) < 60000) {
    if (!older && existing) return existing;
    throw new Error("请间隔一分钟再获取，节省金十额度。");
  }
  lastAttempt.set(kind, Date.now());
  const task = fetchPage(kind, token, cursor ?? undefined).then(value => {
    const byId = new Map((existing?.items ?? []).map(item => [item.id, item]));
    const overlapsHistory = value.items.some(item => byId.has(item.id));
    if (!older && overlapsHistory && existing?.nextCursor !== undefined) {
      value.nextCursor = existing.nextCursor;
    }
    for (const item of value.items) byId.set(item.id, item);
    value.items = [...byId.values()].sort((a,b) => b.time.localeCompare(a.time)).slice(0, 1000);
    value.sources[0]!.count = value.items.length;
    if (cursor && value.nextCursor === cursor) value.nextCursor = null;
    cache.set(kind, value);
    const file = path.join(dataRoot, `jin10-cache-${kind}.json`);
    try {
      writeFileSync(file + ".tmp", JSON.stringify(value), {mode: 0o600});
      renameSync(file + ".tmp", file);
    } catch {
      // A local cache write failure should not discard the fetched page.
    }
    return value;
  }).catch(error => {
    if (error instanceof SyntaxError || error instanceof TypeError || error?.name === "TimeoutError") {
      throw new Error("金十连接或解析失败，请稍后再试。");
    }
    throw error;
  });
  pending.set(kind, task);
  try { return await task; } finally { pending.delete(kind); }
}
