import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { Archive, ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import { defaultUrlTransform, type Components } from "react-markdown";
import { AiComposer, AiMessages } from "../../../core/ai/AiMessages";
import { noRemoteImages } from "../../../core/ai/noRemoteImages";
import { type AiMsg } from "../../../core/ai/useAiChat";
import { investmentMessages, useInvestmentChat } from "@/hooks/useInvestmentChat";
import { SUBSCRIPTION_MODELS } from "@/lib/ai-models";
import { INVESTMENT_LLM_KEY } from "@/lib/llmStore";
import { useAiRuntime } from "@/hooks/useAiRuntime";
import { PanelBottom } from "@/components/PanelBottom";
import { PanelDivider } from "@/components/PanelDivider";
import { request, type Item, type Plot } from "@/components/MarketBoard";
import { DecisionMarkets } from "@/components/DecisionMarkets";
import { EventHorizonPanel } from "@/components/EventHorizonPanel";
import { DecisionCalendar } from "@/components/DecisionCalendar";
import { mergeCalendarEvents, parseCalendarAnswer, type CalendarDraft } from "@/lib/calendarImport";
import { readReflectionTexts, ReflectionDiscipline, type ReflectionTexts } from "@/components/ReflectionDiscipline";
import { compactMarkdownPreviewClassName } from "@/components/MarkdownEditor";
import { ParagraphMarkdownEditor } from "@/components/ParagraphMarkdownEditor";
import { PositionPlans } from "@/components/PositionPlans";
import { decisionAiContext, decisionAiContextSummary, resolveInvestmentAiMode, sendInvestmentAi, type AiModeChoice } from "@/lib/investmentAi";
import { storageGet, storageSet } from "@/lib/storage";
import { decisionAreaTitle, deleteDecision, listDecisions, newDecision, openDecisions, saveDecision, withCapturedExcerpt, type Decision, type DecisionAiContextSelection } from "@/lib/decisionWorkspace";

const button = "rounded border border-border px-3 py-1.5 text-sm hover:border-primary disabled:opacity-50";
const field = "rounded border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary";
const imageType = /^image\/(png|jpeg|webp|gif)$/;
const localImage = /^attachment:([a-f0-9-]{36})$/;
const noteUrlTransform = (url: string, key: string) => key === "src" ? (localImage.test(url) ? url : "") : defaultUrlTransform(url);
const activeDecisionKey = "bb-investment-workspace:active-decision";

type QuestionRecord = { id: string; messageIndex: number; question: string; answer: string; createdAt?: number; executionMode?: "direct" | "agent"; pending: boolean };

function questionRecords(messages: AiMsg[]): QuestionRecord[] {
  const records: QuestionRecord[] = [];
  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index];
    if (message?.role !== "user") continue;
    const reply = messages[index + 1];
    if (reply?.role === "assistant") {
      records.push({ id: String(index), messageIndex: index, question: message.content, answer: reply.content, createdAt: message.createdAt, executionMode: message.executionMode, pending: Boolean(reply.partial) });
      index += 1;
    } else {
      records.push({ id: String(index), messageIndex: index, question: message.content, answer: "", createdAt: message.createdAt, executionMode: message.executionMode, pending: false });
    }
  }
  return records;
}

function formatQuestionTime(timestamp?: number) {
  if (!timestamp) return "历史问答";
  return new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(timestamp);
}

function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function NoteArea({ decision, update }: {
  decision: Decision;
  update: (change: (current: Decision) => Decision) => void;
}) {
  const [imageError, setImageError] = useState("");
  const [clipboardStatus, setClipboardStatus] = useState("");
  const value = decision.notes.decision;
  const title = decision.decisionAreaTitle?.trim() || decisionAreaTitle;

  async function copyNote() {
    try {
      await navigator.clipboard.writeText(value);
      setClipboardStatus("已复制笔记");
    } catch {
      setClipboardStatus("复制失败，可在编辑模式下选中文字后复制。");
    }
  }

  function pastePreview(event: ClipboardEvent<HTMLDivElement>) {
    const text = event.clipboardData.getData("text/plain");
    if (!text) return;
    event.preventDefault();
    update(current => ({
      ...current,
      notes: {
        ...current.notes,
        decision: current.notes.decision ? current.notes.decision + "\n\n" + text : text,
      },
    }));
    setClipboardStatus("已将文字追加到笔记末尾");
  }
  const components = useMemo<Components>(() => ({ ...noRemoteImages,
    img: ({ src, alt }) => {
      const id = typeof src === "string" ? localImage.exec(src)?.[1] : undefined;
      const image = id ? decision.images[id] : undefined;
      return image && /^data:image\/(png|jpeg|webp|gif);base64,/i.test(image)
        ? <img src={image} alt={alt || "已贴入图片"} className="my-2 max-h-[32rem] max-w-full rounded object-contain" />
        : <span className="text-muted-foreground">[图片未加载：{alt || "图片"}]</span>;
    },
  }), [decision.images]);

  async function paste(event: ClipboardEvent<HTMLTextAreaElement>, setDraft: (value: string) => void) {
    const files = [...event.clipboardData.files].filter(file => file.type.startsWith("image/"));
    if (!files.length) return;
    event.preventDefault();
    setImageError("");
    if (files.some(file => !imageType.test(file.type) || file.size > 10 * 1024 * 1024)) {
      setImageError("请贴入 PNG、JPEG、WebP 或 GIF，单张图片最多 10 MB。");
      return;
    }
    const { value: editorText, selectionStart, selectionEnd } = event.currentTarget;
    try {
      const images = await Promise.all(files.map(async file => [crypto.randomUUID(), await readImage(file)] as const));
      const markdown = images.map(([id]) => `![贴图](attachment:${id})`).join("\n");
      const next = editorText.slice(0, selectionStart) + "\n" + markdown + "\n" + editorText.slice(selectionEnd);
      setDraft(next);
      update(current => {
        return { ...current, notes: { ...current.notes, decision: next }, images: { ...current.images, ...Object.fromEntries(images) } };
      });
    } catch { setImageError("读取剪贴板图片失败，请再试一次。"); }
  }

  return <section aria-label={title} className="flex min-h-0 min-w-0 flex-col overflow-hidden">
    <header className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3 py-2">
      <input type="text" aria-label="决策区标题" defaultValue={decision.decisionAreaTitle ?? ""}
        className="min-w-0 flex-1 rounded bg-transparent text-sm font-semibold outline-none placeholder:text-foreground hover:bg-muted/40 focus-visible:ring-1 focus-visible:ring-primary"
        placeholder={decisionAreaTitle}
        onBlur={event => {
          const decisionAreaTitle = event.currentTarget.value;
          if (decisionAreaTitle !== (decision.decisionAreaTitle ?? "")) update(current => ({ ...current, decisionAreaTitle }));
        }} />
      <div className="flex gap-1">
        <button type="button" disabled={!value.trim()} className={button} onClick={() => void copyNote()}>复制笔记</button>
      </div>
    </header>
    <ParagraphMarkdownEditor label={title + " Markdown"} value={value}
      onChange={text => update(current => ({ ...current, notes: { ...current.notes, decision: text } }))}
      onPaste={(event, setDraft) => void paste(event, setDraft)} onPreviewPaste={pastePreview} components={components}
      previewClassName={compactMarkdownPreviewClassName}
      urlTransform={noteUrlTransform} />
    {imageError && <p className="px-3 pb-2 text-xs text-destructive" role="alert">{imageError}</p>}
    {clipboardStatus && <p className="px-3 pb-2 text-xs text-muted-foreground" role="status">{clipboardStatus}</p>}
  </section>;
}

function DecisionPanels({ decision, update }: {
  decision: Decision;
  update: (change: (current: Decision) => Decision) => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(decision.panelHeight);
  const [split, setSplit] = useState(decision.split?.decision ?? 50);
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 1024px)").matches);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const change = () => setWide(query.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);

  const decisionTracks = wide
    ? `minmax(12rem,${split}fr) 1px minmax(12rem,${100 - split}fr)`
    : `minmax(8rem,${split}fr) 1px minmax(16rem,${100 - split}fr)`;
  const tracks: CSSProperties = wide ? { gridTemplateColumns: decisionTracks } : { gridTemplateRows: decisionTracks };
  return <div>
    <div ref={panel} className="grid h-[39rem] min-h-[26rem] overflow-hidden rounded border border-border bg-card/30 lg:h-[max(32rem,57vh)]"
      style={{ ...tracks, height }}>
      <NoteArea decision={decision} update={update} />
      <PanelDivider vertical={wide} value={split} label={wide ? "调整决策区宽度" : "调整决策区高度"}
        onChange={setSplit} onCommit={value => update(current => ({ ...current, split: { decision: value } }))} />
      <DecisionMarkets decision={decision} update={update} />
    </div>
    <PanelBottom panel={panel} label="调整整个编辑区高度" onChange={setHeight}
      onCommit={panelHeight => update(current => ({ ...current, panelHeight }))} />
  </div>;
}

function DecisionAi({ decision, reflectionTexts, initialHeight, initialMessages, onResize, onMessagesChange, onContextSelectionChange, onModeChoiceChange, onCalendarImport }: {
  decision: Decision;
  reflectionTexts: ReflectionTexts;
  initialHeight?: number;
  initialMessages: AiMsg[];
  onResize: (height: number) => void;
  onMessagesChange: (messages: AiMsg[]) => void;
  onContextSelectionChange: (selection?: DecisionAiContextSelection) => void;
  onModeChoiceChange: (choice: AiModeChoice) => void;
  onCalendarImport: (events: CalendarDraft[]) => { added: number; skipped: number };
}) {
  const panel = useRef<HTMLDivElement>(null);
  const messages = useRef<HTMLDivElement>(null);
  const onMessagesChangeRef = useRef(onMessagesChange);
  onMessagesChangeRef.current = onMessagesChange;
  const [height, setHeight] = useState(initialHeight);
  const [activeQuestionId, setActiveQuestionId] = useState("");
  const [calendarPreview, setCalendarPreview] = useState<{ events: CalendarDraft[]; error: string }>();
  const [calendarStatus, setCalendarStatus] = useState("");
  const runtime = useAiRuntime(INVESTMENT_LLM_KEY);
  const selection = decision.aiContextSelection ?? {};
  const context = decisionAiContext(decision, selection, reflectionTexts);
  const contextSummary = decisionAiContextSummary(decision, selection);
  const symbols = [...new Set([decision.positionMarket?.symbol, ...(decision.markets ?? []).map(market => market.symbol)]
    .filter((symbol): symbol is string => Boolean(symbol)))];
  const excludedSymbols = selection.excludedSymbols ?? [];
  const excludedBranches = selection.excludedEventBranches ?? [];
  const selectedByDefault = (value: boolean | undefined) => value !== false;
  const toggleExcluded = (excluded: string[], id: string, checked: boolean) =>
    checked ? excluded.filter(item => item !== id) : [...new Set([...excluded, id])];
  const chat = useInvestmentChat(decision.id, args => sendInvestmentAi(args, context), initialMessages);
  const records = questionRecords(chat.msgs);
  const activeRecord = records.find(record => record.id === activeQuestionId) ?? records.at(-1);
  useEffect(() => { setCalendarPreview(undefined); setCalendarStatus(""); }, [activeRecord?.id, activeRecord?.answer]);
  function removeRecord(record: QuestionRecord) {
    if (chat.loading || record.pending) return;
    const next = records.filter(item => item.id !== record.id);
    chat.removeTurn(record.messageIndex);
    setActiveQuestionId(next.at(-1)?.id ?? "");
  }
  function sendQuestion(text: string) {
    const mode = resolveInvestmentAiMode(text, decision.aiModeChoice ?? "auto");
    void chat.submit(text, undefined, mode);
  }
  const source = runtime.config?.source;
  const subscription = SUBSCRIPTION_MODELS.find(item => item.provider === source?.provider);
  const subscriptionName = source?.provider === "cli-codex" ? "ChatGPT 订阅" : subscription?.name;
  const model = source?.model.trim();
  const title = subscriptionName
    ? model && model !== subscription?.id ? model + " · " + subscriptionName : subscriptionName
    : model || "未接入投研 AI";
  useEffect(() => {
    messages.current?.scrollTo({ top: messages.current.scrollHeight, behavior: "smooth" });
  }, [chat.msgs.length, chat.loading]);
  useEffect(() => {
    if (records.length && (!activeQuestionId || !records.some(record => record.id === activeQuestionId))) {
      setActiveQuestionId(records.at(-1)?.id ?? "");
    }
  }, [records.length, activeQuestionId]);
  useEffect(() => {
    if (chat.loading && records.at(-1)?.pending) setActiveQuestionId(records.at(-1)!.id);
  }, [chat.loading, records.length]);
  useEffect(() => { onMessagesChangeRef.current(chat.msgs); }, [chat.msgs]);
  return <div>
    <div ref={panel} role="region" aria-label={title} style={{ height }}
      className="flex min-h-[8rem] min-w-0 flex-col rounded border border-border bg-card/30">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3 py-2">
        <h2 className="min-w-0 truncate text-sm font-semibold" title={title}>{title}</h2>
        <Link to="/settings/ai?type=investment" className="text-xs text-primary hover:underline">配置投研 AI</Link>
      </header>
      <details className="group shrink-0 border-b border-border/60 px-3 py-1.5 text-[11px] text-muted-foreground">
        <summary className="cursor-pointer truncate" aria-label="查看本轮随问题发送的当前决策卡上下文">
          每轮附带当前决策卡：{contextSummary}；持仓为卡片记录，非券商实时账户
        </summary>
        <div className="mt-2 space-y-2 rounded border border-border/60 bg-background/40 p-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" className="accent-blue-500" checked={selectedByDefault(selection.includePosition)}
              onChange={event => onContextSelectionChange({ ...selection, includePosition: event.currentTarget.checked })} />持仓信息</label>
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" className="accent-blue-500" checked={selectedByDefault(selection.includeDecisionNote)}
              onChange={event => onContextSelectionChange({ ...selection, includeDecisionNote: event.currentTarget.checked })} />操作图表</label>
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" className="accent-blue-500" checked={Boolean(selection.includeChartDrawings)}
              onChange={event => onContextSelectionChange({ ...selection, includeChartDrawings: event.currentTarget.checked })} />行情标注</label>
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" className="accent-blue-500" checked={Boolean(selection.includeEventHorizon)}
              disabled={!decision.eventHorizon?.topic.trim()}
              onChange={event => onContextSelectionChange({ ...selection, includeEventHorizon: event.currentTarget.checked })} />事件视界</label>
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" className="accent-blue-500" checked={Boolean(selection.includeReflection)}
              onChange={event => onContextSelectionChange({ ...selection, includeReflection: event.currentTarget.checked })} />感悟</label>
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" className="accent-blue-500" checked={Boolean(selection.includeDiscipline)}
              onChange={event => onContextSelectionChange({ ...selection, includeDiscipline: event.currentTarget.checked })} />纪律</label>
            <button type="button" className="ml-auto text-primary hover:underline"
              onClick={() => onContextSelectionChange(undefined)}>恢复默认</button>
          </div>
          {symbols.length > 0 && <fieldset className="flex flex-wrap gap-x-4 gap-y-2 border-t border-border/50 pt-2">
            <legend className="px-1">本轮标的（持仓标的随持仓设置）</legend>
            {symbols.map(symbol => <label key={symbol} className="inline-flex items-center gap-1.5">
              <input type="checkbox" className="accent-blue-500" checked={!excludedSymbols.includes(symbol) || (selectedByDefault(selection.includePosition) && symbol === decision.positionMarket?.symbol)}
                disabled={selectedByDefault(selection.includePosition) && symbol === decision.positionMarket?.symbol}
                onChange={event => onContextSelectionChange({ ...selection, excludedSymbols: toggleExcluded(excludedSymbols, symbol, event.currentTarget.checked) })} />{symbol}
            </label>)}
          </fieldset>}
          {selection.includeEventHorizon && decision.eventHorizon?.branches.length ? <fieldset className="flex flex-wrap gap-x-4 gap-y-2 border-t border-border/50 pt-2">
            <legend className="px-1">事件视界分支</legend>
            {decision.eventHorizon.branches.map(branch => <label key={branch.id} className="inline-flex items-center gap-1.5">
              <input type="checkbox" className="accent-blue-500" checked={!excludedBranches.includes(branch.id)}
                onChange={event => onContextSelectionChange({ ...selection, excludedEventBranches: toggleExcluded(excludedBranches, branch.id, event.currentTarget.checked) })} />{branch.name}
            </label>)}
          </fieldset> : null}
        </div>
        <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded bg-muted/20 p-2 font-sans">{context}</pre>
      </details>
      {records.length > 0 && <div role="tablist" aria-label="已保存的 AI 问答" className="flex min-w-0 shrink-0 gap-1 overflow-x-auto border-b border-border px-2 py-1.5">
        {records.map((record, index) => <div key={record.id} className="flex max-w-64 shrink-0 items-center rounded border border-border" data-active={record.id === activeRecord?.id}>
          <button type="button" role="tab" aria-selected={record.id === activeRecord?.id}
            onClick={() => setActiveQuestionId(record.id)} title={`${formatQuestionTime(record.createdAt)} · ${record.question}`}
            className="max-w-56 truncate px-2.5 py-1 text-xs aria-selected:text-primary">
            {index + 1}. {record.question || "未命名问题"}{record.pending ? " · 回答中" : ""}
          </button>
          <button type="button" aria-label={`删除问答：${record.question}`} title="删除这条问答" disabled={chat.loading || record.pending}
            onClick={() => removeRecord(record)}
            className="px-2 py-1 text-xs text-muted-foreground hover:text-destructive disabled:cursor-not-allowed disabled:opacity-40">×</button>
        </div>)}
      </div>}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border/60 px-3 py-1.5 text-[11px] text-muted-foreground">
        <label className="flex items-center gap-1.5">本轮模式
          <select aria-label="投研 AI 本轮模式" value={decision.aiModeChoice ?? "auto"}
            onChange={event => onModeChoiceChange(event.currentTarget.value as AiModeChoice)}
            className="rounded border border-blue-500/70 bg-background px-2 py-1 text-xs text-blue-300 outline-none focus-visible:ring-1 focus-visible:ring-blue-400">
            <option value="auto">自动</option><option value="direct">模型直答</option><option value="agent">Agent 检索</option>
          </select>
        </label>
        <span>自动：普通问题直答，明确查行情、资讯或资料时用 Agent。</span>
      </div>
      {chat.loading && <p role="status" className="shrink-0 border-b border-border px-3 py-2 text-sm text-primary">
        {records.at(-1)?.executionMode === "agent" ? "Agent 正在检索或整理回答" : "模型正在生成回答"}，请等待。切换卡片后仍会继续，请勿重复提交。
      </p>}
      <div ref={messages} className={`min-h-0 flex-1 overflow-y-auto ${height == null ? "max-h-96" : ""}`}>
        {(activeRecord || chat.err || chat.info) && <AiMessages
          msgs={activeRecord ? [
            { role: "user", content: activeRecord.question, createdAt: activeRecord.createdAt, executionMode: activeRecord.executionMode },
            ...(activeRecord.answer || activeRecord.pending ? [{ role: "assistant" as const, content: activeRecord.answer, partial: activeRecord.pending }] : []),
          ] : []}
          loading={Boolean(chat.loading && activeRecord?.pending)} err={chat.err} info={chat.info} />}
      </div>
      {activeRecord?.answer && !activeRecord.pending && !chat.loading && <div className="shrink-0 border-t border-border px-3 py-2">
        <button type="button" className={button} onClick={() => {
          setCalendarPreview(parseCalendarAnswer(activeRecord.answer)); setCalendarStatus("");
        }}>预览回答中的日历</button>
        {calendarPreview && <div className="mt-2 max-h-52 overflow-auto text-sm">
          {calendarPreview.error ? <p role="alert">{calendarPreview.error}</p> : <>
            <p className="text-xs text-muted-foreground">将加入当前决策卡；同日同名事件跳过，已有备注保留。</p>
            <ul className="my-2 space-y-1">{calendarPreview.events.map((event, index) => <li key={index}>
              {event.date} {event.time || "时间待确认"} · {event.title} · {{ highest: "最高", high: "高", medium: "中", low: "低" }[event.priority]}
            </li>)}</ul>
            <button type="button" className={button} onClick={() => {
              try {
                const result = onCalendarImport(calendarPreview.events);
                setCalendarStatus(`新增 ${result.added} 项，跳过重复 ${result.skipped} 项；已定位到日历并开启跨月显示。`);
                setCalendarPreview(undefined);
              } catch {
                setCalendarStatus("未能加入日历，请刷新后重试；预览仍保留。");
              }
            }}>加入日历（{calendarPreview.events.length} 项）</button>
          </>}
        </div>}
        {calendarStatus && <p role="status" className="mt-2 text-xs text-muted-foreground">{calendarStatus}</p>}
      </div>}
      <div className="shrink-0">
        <AiComposer placeholder={runtime.status === "ok" ? "输入问题，回车发送" : "请先接入投研 AI"}
          disabled={runtime.status !== "ok" || chat.loading} onSend={sendQuestion} onStop={chat.loading ? chat.abort : undefined} />
      </div>
    </div>
    <PanelBottom panel={panel} label="调整 AI 对话区高度" onChange={setHeight} onCommit={onResize} />
  </div>;
}

export function DecisionWorkspace() {
  const database = useRef<IDBDatabase | null>(null);
  const current = useRef<Decision[]>([]);
  const pending = useRef(new Map<string, Decision>());
  const draggingDecision = useRef<string | null>(null);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [showCompleted, setShowCompleted] = useState(false);
  const [capturingId, setCapturingId] = useState("");
  const [snapshotError, setSnapshotError] = useState("");
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [reflectionTexts, setReflectionTexts] = useState<ReflectionTexts>(readReflectionTexts);
  const [active, setActive] = useState("");
  const [ready, setReady] = useState(false);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const [loadError, setLoadError] = useState(false);
  const [calendarReveal, setCalendarReveal] = useState<{ date: string; request: number; decisionId: string }>();

  useEffect(() => {
    let disposed = false;
    void openDecisions().then(async db => {
      if (disposed) { db.close(); return; }
      database.current = db;
      const stored = await listDecisions(db);
      if (disposed) return;
      current.current = stored;
      setDecisions(stored);
      const remembered = storageGet(activeDecisionKey);
      const selected = stored.find(item => item.id === remembered) ?? stored.find(item => item.completedAt === undefined) ?? stored[0];
      setActive(selected?.id ?? "");
      setShowCompleted(selected?.completedAt !== undefined);
      setReady(true);
    }).catch(() => { if (!disposed) setLoadError(true); });
    return () => {
      disposed = true;
      database.current?.close();
      database.current = null;
    };
  }, []);

  function persist(decision: Decision) {
    const db = database.current;
    if (!db) return;
    const aiMessages = investmentMessages(decision.id);
    if (aiMessages) decision = { ...decision, aiMessages };
    pending.current.set(decision.id, decision);
    setSaveState("saving");
    return saveDecision(db, decision).then(() => {
      if (pending.current.get(decision.id) !== decision) return true;
      pending.current.delete(decision.id);
      if (!pending.current.size) setSaveState("saved");
      return true;
    }).catch(() => {
      if (pending.current.get(decision.id) === decision) setSaveState("error");
      return false;
    });
  }

  useEffect(() => {
    if (saveState === "saved") return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saveState]);

  function selectDecision(id: string) {
    setActive(id);
    storageSet(activeDecisionKey, id);
    if (current.current.find(item => item.id === id)?.completedAt !== undefined) setShowCompleted(true);
  }

  function create() {
    const decision = newDecision(current.current.length + 1);
    if (current.current.some(item => item.sortOrder !== undefined)) {
      decision.sortOrder = Math.max(...current.current.map(item => item.sortOrder ?? -1)) + 1;
    }
    current.current = [...current.current, decision];
    setDecisions(current.current);
    selectDecision(decision.id);
    persist(decision);
  }

  async function removeCurrent() {
    const db = database.current;
    const decision = current.current.find(item => item.id === active);
    if (!db || !decision) return;
    const name = decision.title.trim() || "未命名决策";
    if (!window.confirm("确定删除「" + name + "」？其中的行情标注、事件视界和 AI 对话也会一起删除，且无法恢复。")) return;
    const oldIndex = current.current.findIndex(item => item.id === decision.id);
    try {
      await deleteDecision(db, decision.id);
      pending.current.delete(decision.id);
      current.current = current.current.filter(item => item.id !== decision.id);
      setDecisions(current.current);
      const next = current.current[Math.min(oldIndex, current.current.length - 1)];
      selectDecision(next?.id ?? "");
      if (!pending.current.size) setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  }

  function update(id: string, change: (current: Decision) => Decision) {
    const before = current.current.find(item => item.id === id);
    if (!before || !database.current) return;
    const after = change(before);
    current.current = current.current.map(item => item.id === id ? after : item);
    setDecisions(current.current);
    return persist(after);
  }

  async function completeDecision(id: string) {
    const ongoing = current.current.filter(item => item.completedAt === undefined);
    const index = ongoing.findIndex(item => item.id === id);
    if (index < 0 || capturingId) return;
    const decision = ongoing[index]!;
    setCapturingId(id);
    setSnapshotError("");
    try {
      const controller = new AbortController();
      const markets = decision.markets ?? [];
      const symbols = [...new Set([...markets.map(item => item.symbol), ...(decision.positionMarket ? [decision.positionMarket.symbol] : [])])];
      const [quotes, ...plots] = await Promise.all([
        symbols.length ? request<{ items: Item[] }>({ mode: "watch", symbols: JSON.stringify(symbols) }, controller.signal) : Promise.resolve({ items: [] }),
        ...markets.map(market => request<Plot>({ mode: "chart", symbol: market.symbol, period: market.period ?? "day" }, controller.signal)),
      ]);
      const snapshots = Object.fromEntries(markets.map((market, marketIndex) => {
        const quote = quotes.items.find(item => item.key === market.symbol);
        return [market.symbol, { period: market.period ?? "day", plot: plots[marketIndex]!,
          quote: quote ? { price: quote.price, change_pct: quote.change_pct } : undefined }];
      }));
      if (plots.some(plot => !plot || plot.bars.length < 2)) throw new Error("部分行情没有可保存的 K 线，请刷新行情后重试。");
      const positionQuote = quotes.items.find(item => item.key === decision.positionMarket?.symbol);
      if (decision.positionTrades?.length && decision.positionMarket && (positionQuote?.price == null || !Number.isFinite(positionQuote.price))) {
        throw new Error("持仓现价暂不可用，无法冻结盈亏，请稍后重试。");
      }
      const capturedAt = Date.now();
      update(id, item => ({ ...item, completedAt: capturedAt, marketSnapshot: {
        capturedAt, markets: snapshots,
        positionQuote: positionQuote?.price == null ? undefined : {
          symbol: positionQuote.key, price: positionQuote.price, change: positionQuote.change_pct,
        },
      } }));
      setShowCompleted(true);
      selectDecision(ongoing[index + 1]?.id ?? ongoing[index - 1]?.id ?? "");
    } catch (error) {
      setSnapshotError(error instanceof Error ? error.message : "保存行情快照失败，请重试。");
    } finally {
      setCapturingId("");
    }
  }

  function restoreDecision(id: string) {
    update(id, item => ({ ...item, completedAt: undefined,
      sortOrder: current.current.some(decision => decision.sortOrder !== undefined)
        ? Math.max(-1, ...current.current.map(decision => decision.sortOrder ?? -1)) + 1 : Date.now() }));
    selectDecision(id);
  }

  function moveDecision(sourceId: string, targetId: string) {
    const ordered = [...current.current];
    const from = ordered.findIndex(item => item.id === sourceId);
    const to = ordered.findIndex(item => item.id === targetId);
    if (from < 0 || to < 0 || from === to) return;
    const [moved] = ordered.splice(from, 1);
    ordered.splice(to, 0, moved!);
    current.current = ordered.map((item, index) => ({ ...item, sortOrder: index }));
    setDecisions(current.current);
    current.current.forEach(persist);
  }

  const ongoingDecisions = decisions.filter(item => item.completedAt === undefined);
  const completedDecisions = decisions.filter(item => item.completedAt !== undefined)
    .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
  const decision = decisions.find(item => item.id === active);
  return <div className="space-y-3">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-lg font-semibold">投研工作台</h1>
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        {ready && <span role="status">{saveState === "saving" ? "保存中…" : saveState === "saved" ? "已保存到当前浏览器" : "保存失败"}</span>}
        {saveState === "error" && <button type="button" className="text-primary" onClick={() => [...pending.current.values()].forEach(persist)}>重试保存</button>}
      </div>
    </header>
    <div className="flex flex-wrap items-center gap-2 border-b border-border pb-2" role="group" aria-label="切换决策">
      {ongoingDecisions.map((item, index) => <button key={item.id} type="button" title="拖动调整顺序；Alt + 左右方向键移动"
        draggable aria-pressed={item.id === active} onClick={() => selectDecision(item.id)}
        onDragStart={event => { draggingDecision.current = item.id; event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", item.id); }}
        onDragOver={event => { if (!draggingDecision.current || draggingDecision.current === item.id) return; event.preventDefault(); event.dataTransfer.dropEffect = "move"; setDropTarget(item.id); }}
        onDrop={event => { event.preventDefault(); const source = draggingDecision.current; draggingDecision.current = null; setDropTarget(null); if (source) moveDecision(source, item.id); }}
        onDragEnd={() => { draggingDecision.current = null; setDropTarget(null); }}
        onKeyDown={event => { if (!event.altKey || !["ArrowLeft", "ArrowRight"].includes(event.key)) return; event.preventDefault(); const target = ongoingDecisions[index + (event.key === "ArrowLeft" ? -1 : 1)]; if (target) moveDecision(item.id, target.id); }}
        className={"max-w-full cursor-grab truncate rounded border px-3 py-1.5 text-sm hover:bg-muted/50 active:cursor-grabbing aria-pressed:border-primary/40 aria-pressed:bg-primary/10 aria-pressed:text-primary " + (dropTarget === item.id ? "border-primary bg-primary/10" : "border-transparent")}>
        {item.title.trim() || "决策 " + (index + 1)}
      </button>)}
      <button type="button" className={button + " inline-flex items-center gap-1.5 text-muted-foreground hover:text-primary"}
        disabled={!ready} onClick={create}>
        <Plus className="h-3.5 w-3.5 shrink-0" />新建决策
      </button>
      {completedDecisions.length > 0 && <button type="button"
        className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded px-2 py-1.5 text-xs text-muted-foreground hover:bg-muted/30 hover:text-foreground focus-visible:outline-primary"
        aria-expanded={showCompleted} aria-controls="completed-decisions" onClick={() => setShowCompleted(value => !value)}>
        {showCompleted ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        <Archive className="h-3.5 w-3.5" />已完成决策（{completedDecisions.length}）
      </button>}
    </div>
    {showCompleted && completedDecisions.length > 0 && <section id="completed-decisions" className="flex flex-wrap gap-2 border-b border-border pb-2" aria-label="已完成决策">
        {completedDecisions.map(item => <button key={item.id} type="button" aria-pressed={item.id === active}
          className="max-w-full rounded border border-border px-3 py-1.5 text-left text-sm hover:border-primary aria-pressed:border-primary aria-pressed:text-primary"
          onClick={() => selectDecision(item.id)}>
          <span className="block truncate">{item.title.trim() || "未命名决策"}</span>
          <span className="block text-[11px] text-muted-foreground">完成于 {new Date(item.completedAt!).toLocaleDateString("zh-CN", { timeZone: "Asia/Shanghai" })}</span>
        </button>)}
    </section>}
    {snapshotError && <p role="alert" className="text-sm text-destructive">{snapshotError}</p>}
    <div className="min-h-[65vh]">
      {decision ? <div className="min-w-0 space-y-3" key={decision.id}>
        <div className="flex min-w-0 items-center gap-2">
          <input aria-label="决策名称" placeholder="决策名称" className={field + " min-w-0 flex-1"} maxLength={80} defaultValue={decision.title}
            onBlur={event => {
              const title = event.currentTarget.value;
              if (title !== decision.title) update(decision.id, item => ({ ...item, title }));
            }} />
          {decision.completedAt !== undefined && <span className="shrink-0 text-xs text-muted-foreground">已完成{!decision.marketSnapshot && " · 无完成时行情快照"}</span>}
          <button type="button" disabled={Boolean(capturingId)} className={button + " shrink-0"} onClick={() => decision.completedAt === undefined
            ? void completeDecision(decision.id) : restoreDecision(decision.id)}>
            {capturingId === decision.id ? "保存行情中…" : decision.completedAt === undefined ? "标记完成" : "恢复进行中"}
          </button>
          <button type="button" className={button + " inline-flex shrink-0 items-center gap-1.5 text-destructive hover:border-destructive"}
            onClick={() => void removeCurrent()}>
            <Trash2 className="h-3.5 w-3.5" />删除决策
          </button>
        </div>
        {decision.completedAt !== undefined && <p className="text-xs text-muted-foreground">
          {decision.marketSnapshot
            ? `行情和持仓报价冻结于 ${new Date(decision.marketSnapshot.capturedAt).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false })}，后续不自动更新。`
            : "此卡完成时尚未保存行情快照，无法还原当时价格。若要冻结当前行情，可恢复进行中后重新标记完成。"}
        </p>}
        <DecisionPanels decision={decision} update={change => update(decision.id, change)} />
        <PositionPlans key={decision.id} decision={decision} update={change => update(decision.id, change)} />
        <EventHorizonPanel value={decision.eventHorizon} initialHeight={decision.eventHorizonPanelHeight}
          initialMapWidth={decision.eventHorizonMapWidth}
          contentHeights={decision.eventHorizonContentHeights}
          onContentResize={(node, height) => update(decision.id, item => ({
            ...item, eventHorizonContentHeights: { ...item.eventHorizonContentHeights, [node]: height },
          }))}
          onMapResize={eventHorizonMapWidth => update(decision.id, item => ({ ...item, eventHorizonMapWidth }))}
          onResize={eventHorizonPanelHeight => update(decision.id, item => ({ ...item, eventHorizonPanelHeight }))}
          update={change => update(decision.id, item => ({ ...item, eventHorizon: change(item.eventHorizon) }))} />
        <DecisionCalendar events={decision.calendarEvents ?? []} reveal={calendarReveal?.decisionId === decision.id ? calendarReveal : undefined}
          onCapture={async (id, branchId, parentId, excerpt) => {
            const saved = await update(id, item => withCapturedExcerpt(item, branchId, parentId, excerpt));
            if (!saved) throw new Error("保存失败，请重试。");
          }}
          onChange={calendarEvents => update(decision.id, item => ({ ...item, calendarEvents }))} />
        <ReflectionDiscipline onTextChange={setReflectionTexts} />
        <DecisionAi decision={decision} reflectionTexts={reflectionTexts} initialHeight={decision.aiPanelHeight} initialMessages={decision.aiMessages ?? []}
          onCalendarImport={drafts => {
            const before = current.current.find(item => item.id === decision.id);
            if (!before || !database.current) throw new Error("决策卡未就绪");
            const existing = before.calendarEvents ?? [];
            const merged = mergeCalendarEvents(existing, drafts);
            update(decision.id, item => ({ ...item, calendarEvents: merged }));
            const date = drafts.map(item => item.date).sort()[0];
            if (date) setCalendarReveal({ date, request: Date.now(), decisionId: decision.id });
            return { added: merged.length - existing.length, skipped: drafts.length - (merged.length - existing.length) };
          }}
          onResize={aiPanelHeight => update(decision.id, item => ({ ...item, aiPanelHeight }))}
          onMessagesChange={aiMessages => update(decision.id, item => ({ ...item, aiMessages }))}
          onContextSelectionChange={aiContextSelection => update(decision.id, item => ({ ...item, aiContextSelection }))}
          onModeChoiceChange={aiModeChoice => update(decision.id, item => ({ ...item, aiModeChoice }))} />
      </div> : <div className="grid place-items-center rounded border border-border bg-card/30 p-6 text-sm text-muted-foreground">
        {loadError ? <p role="alert">无法读取浏览器里的决策记录，请刷新后重试。</p>
          : ready ? <div className="grid justify-items-center gap-3">
            {completedDecisions.length > 0 && <p>当前没有进行中的决策，可从“已完成决策”查看历史。</p>}
            <button type="button" className={button} onClick={create}>{completedDecisions.length > 0 ? "新建决策" : "新建第一个决策"}</button>
          </div> : <p role="status">正在读取决策记录…</p>}
      </div>}
    </div>
  </div>;
}
