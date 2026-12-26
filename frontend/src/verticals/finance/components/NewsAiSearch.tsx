import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { AiComposer, AiMessages } from "../../../core/ai/AiMessages";
import { useAiRuntime } from "@/hooks/useAiRuntime";
import { SUBSCRIPTION_MODELS } from "@/lib/ai-models";
import { INVESTMENT_LLM_KEY } from "@/lib/llmStore";
import { removeNewsSearch, stopNewsSearch, submitNewsSearch, useNewsSearchChat } from "@/lib/newsSearchChat";
import { storageGet, storageSet } from "@/lib/storage";

type SearchRun = { id: string; createdAt: number };
type SearchTab = { id: string; query: string; createdAt: number; runs: SearchRun[]; activeRunId: string };
const STORE = "bb-news-ai-search-tabs:v1";
const ACTIVE = "bb-news-ai-search-active";

function readTabs(): SearchTab[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORE) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw.flatMap(value => {
      if (!value || typeof value !== "object") return [];
      const tab = value as Partial<SearchTab>;
      if (typeof tab.id !== "string" || typeof tab.query !== "string" || typeof tab.createdAt !== "number") return [];
      const runs = Array.isArray(tab.runs)
        ? tab.runs.filter((run): run is SearchRun => !!run && typeof run.id === "string" && typeof run.createdAt === "number")
        : [{ id: tab.id, createdAt: tab.createdAt }];
      const validRuns = runs.length ? runs : [{ id: tab.id, createdAt: tab.createdAt }];
      return [{ id: tab.id, query: tab.query, createdAt: tab.createdAt, runs: validRuns,
        activeRunId: validRuns.some(run => run.id === tab.activeRunId) ? tab.activeRunId! : validRuns.at(-1)!.id }];
    });
  } catch { return []; }
}

function formatRunTime(timestamp: number) {
  return new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(timestamp);
}

function searchPrompt(query: string) {
  return `请围绕下面的问题进行联网检索和核实，优先使用一手、权威、可打开的来源，并把检索结果整理成投研资讯卡片：\n${query}\n\n输出要求：先用“置顶重点”列出最多 3 条最重要、对市场可能有影响的内容；再用“按时间梳理”按北京时间从新到旧排列其余重要信息。每条都写明发生时间（精确时间未知时注明日期或“时间未披露”）、标题、简明事实摘要、可能的市场关联，以及来源名称和原文链接。若问题涉及行情或成交量，注明统计区间、单位和数据截至时间。不要把推测写成事实，不要编造时间、价格或链接；无法核实的内容要明确标“待核实”。结尾写明本次检索覆盖范围和缺口。`;
}

function ResultChat({ tab, run, onRerun, rerunning }: { tab: SearchTab; run: SearchRun; onRerun: () => void; rerunning: boolean }) {
  const runtime = useAiRuntime(INVESTMENT_LLM_KEY);
  const source = runtime.config?.source;
  const subscription = SUBSCRIPTION_MODELS.find(item => item.provider === source?.provider);
  const subscriptionName = source?.provider === "cli-codex" ? "ChatGPT 订阅" : subscription?.name;
  const model = source?.model.trim();
  const modelLabel = subscriptionName
    ? model && model !== subscription?.id ? `${model} · ${subscriptionName}` : subscriptionName
    : model || "未接入投研 AI";
  const chat = useNewsSearchChat(run.id);
  const loading = Boolean(chat.request);

  return <div className="min-w-0">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
      <div className="min-w-0">
        <h3 className="truncate text-sm font-semibold" title={tab.query}>{tab.query}</h3>
        <p className="mt-0.5 text-[11px] text-muted-foreground">检索于 {formatRunTime(run.createdAt)} · Agent 检索 · 投研 AI · {modelLabel}</p>
      </div>
      <button type="button" disabled={runtime.status !== "ok" || rerunning} onClick={onRerun}
        className="shrink-0 rounded border border-border px-2.5 py-1.5 text-xs text-primary hover:border-primary disabled:opacity-50">
        {rerunning ? "检索中…" : "再次检索"}
      </button>
    </div>
    {runtime.status !== "ok" && <p className="px-3 py-3 text-sm text-muted-foreground">
      请先<Link className="text-primary hover:underline" to="/settings/ai?type=investment">配置投研 AI</Link>，然后重新搜索。
    </p>}
    {chat.messages.length > 0 && <div className="max-h-[38rem] overflow-y-auto">
      <AiMessages msgs={chat.messages} loading={loading} waitingStartedAt={chat.requestStartedAt} err={chat.error ?? null} info={chat.warning ?? null} />
    </div>}
    {chat.messages.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground" role={chat.error ? "alert" : "status"}>{chat.error ?? "这次搜索暂无结果。"}</p>}
    {chat.error && chat.failure && <details className="px-3 pb-3 text-xs text-muted-foreground"><summary className="cursor-pointer">错误详情</summary><p className="mt-2">错误类型：{chat.failure.code} · HTTP 状态：{chat.failure.status || "未收到响应"}</p></details>}
    <p className="border-t border-border px-3 py-2 text-[11px] text-muted-foreground">AI 检索可能不完整，请打开来源核对。</p>
    <AiComposer placeholder={runtime.status === "ok" ? "继续追问或补充搜索条件，回车发送" : "请先配置投研 AI"}
      disabled={runtime.status !== "ok" || loading} onSend={text => void submitNewsSearch(tab.id, text)}
      onStop={loading ? () => stopNewsSearch(tab.id) : undefined} />
  </div>;
}

export function NewsAiSearch() {
  const runtime = useAiRuntime(INVESTMENT_LLM_KEY);
  const source = runtime.config?.source;
  const subscription = SUBSCRIPTION_MODELS.find(item => item.provider === source?.provider);
  const subscriptionName = source?.provider === "cli-codex" ? "ChatGPT 订阅" : subscription?.name;
  const model = source?.model.trim();
  const modelLabel = subscriptionName
    ? model && model !== subscription?.id ? `${model} · ${subscriptionName}` : subscriptionName
    : model || "未接入投研 AI";
  const [savedTabs, setSavedTabs] = useState<SearchTab[]>(readTabs);
  const [active, setActive] = useState(() => storageGet(ACTIVE) ?? "");
  const [query, setQuery] = useState("");
  const [storageWarning, setStorageWarning] = useState("");
  const [rerunning, setRerunning] = useState<string>();
  const tabs = savedTabs;
  const current = tabs.find(tab => tab.id === active);
  const currentRun = current?.runs.find(run => run.id === current.activeRunId) ?? current?.runs.at(-1);

  useEffect(() => {
    try { localStorage.setItem(STORE, JSON.stringify(savedTabs)); setStorageWarning(""); }
    catch { setStorageWarning("浏览器存储不可用，搜索标签可能无法在刷新后保留。"); }
  }, [savedTabs]);
  useEffect(() => { if (!tabs.some(tab => tab.id === active)) setActive(tabs[0]?.id ?? ""); }, [tabs, active]);
  useEffect(() => { if (active) storageSet(ACTIVE, active); }, [active]);

  function search(event: FormEvent) {
    event.preventDefault();
    const text = query.trim();
    if (!text || runtime.status !== "ok") return;
    const createdAt = Date.now();
    const run = { id: crypto.randomUUID(), createdAt };
    const tab: SearchTab = { id: crypto.randomUUID(), query: text, createdAt, runs: [run], activeRunId: run.id };
    setSavedTabs(current => [...current, tab]);
    setActive(tab.id);
    setQuery("");
    void submitNewsSearch(run.id, text, searchPrompt);
  }

  function remove(tab: SearchTab) {
    setSavedTabs(items => items.filter(item => item.id !== tab.id));
    tab.runs.forEach(run => removeNewsSearch(run.id));
    if (active === tab.id) setActive(tabs.find(item => item.id !== tab.id)?.id ?? "");
  }

  function rerun(tab: SearchTab) {
    if (runtime.status !== "ok" || rerunning === tab.id) return;
    const run = { id: crypto.randomUUID(), createdAt: Date.now() };
    setRerunning(tab.id);
    setSavedTabs(items => items.map(item => item.id === tab.id
      ? { ...item, runs: [...item.runs, run], activeRunId: run.id }
      : item));
    void submitNewsSearch(run.id, tab.query, searchPrompt).finally(() => setRerunning(current => current === tab.id ? undefined : current));
  }

  function selectRun(tab: SearchTab, run: SearchRun) {
    setSavedTabs(items => items.map(item => item.id === tab.id ? { ...item, activeRunId: run.id } : item));
  }

  return <section className="glass min-w-0 overflow-hidden" aria-label="资讯搜索">
    <div className="workspace-panel-head">
      <div><h2 title={modelLabel}>{modelLabel}</h2><p className="mt-1 text-[11px] font-normal text-muted-foreground">资讯搜索固定使用 Agent 检索，默认沿用投研 AI 的模型配置</p></div>
    </div>
    <form onSubmit={search} className="flex flex-wrap gap-2 border-b border-border p-3">
      <input aria-label="搜索资讯或行情" className="min-w-[12rem] flex-1 rounded border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
        value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索新闻、政策、个股或行情，如：今天白银新闻、QQQ 成交量" />
      <button type="submit" disabled={!query.trim() || runtime.status !== "ok"} className="rounded border border-primary bg-primary/15 px-4 py-2 text-sm font-semibold text-primary hover:bg-primary/25 disabled:opacity-50">搜索</button>
    </form>
    {storageWarning && <p role="alert" className="border-b border-border px-3 py-2 text-xs text-warning">{storageWarning}</p>}
    {tabs.length > 0 ? <>
      <div role="tablist" aria-label="已搜索内容" className="flex min-w-0 gap-1 overflow-x-auto border-b border-border px-3 py-2">
        {tabs.map(tab => <div key={tab.id} className="flex shrink-0 items-center rounded border border-border" data-active={active === tab.id}>
          <button type="button" role="tab" aria-selected={active === tab.id} onClick={() => setActive(tab.id)}
            title={tab.query} className="max-w-48 truncate px-2.5 py-1.5 text-xs aria-selected:text-primary">{tab.query}</button>
          <button type="button" aria-label={`删除搜索结果：${tab.query}`} title="删除搜索结果" onClick={() => remove(tab)} className="px-2 py-1.5 text-xs text-muted-foreground hover:text-destructive">×</button>
        </div>)}
      </div>
      {current && currentRun ? <>
        {current.runs.length > 1 && <div role="tablist" aria-label="检索历史" className="flex flex-wrap items-center gap-1.5 border-b border-border px-3 py-2">
          <span className="mr-1 text-[11px] text-muted-foreground">历史检索</span>
          {current.runs.map(run => <button key={run.id} type="button" role="tab" aria-selected={run.id === currentRun.id}
            onClick={() => selectRun(current, run)}
            className="rounded border border-border px-2 py-1 text-[11px] aria-selected:border-primary aria-selected:text-primary">{formatRunTime(run.createdAt)}</button>)}
        </div>}
        <ResultChat key={currentRun.id} tab={current} run={currentRun} rerunning={rerunning === current.id} onRerun={() => rerun(current)} />
      </> : null}
    </> : <p className="p-4 text-sm text-muted-foreground">输入多个主题分别搜索；每次搜索都会自动保存为横向标签，可随时删除。</p>}
  </section>;
}
