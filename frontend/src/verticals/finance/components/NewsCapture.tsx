import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { captureNewsExcerpt, listCaptureTargets, type CaptureTarget } from "@/lib/decisionWorkspace";
import { publicLink } from "@/lib/eventHorizon";
import type { EventEvidence } from "@/lib/eventHorizon";

export type CaptureExcerpt = (decisionId: string, branchId: string, parentId: string, excerpt: EventEvidence) => Promise<void>;

type Excerpt = { x: number; y: number; text: string; url: string };
const field = "w-full rounded border border-border bg-background px-2 py-1.5 text-sm";
const button = "rounded border border-border px-2 py-1.5 text-xs hover:border-primary disabled:opacity-50";

function CaptureMenu({ excerpt, direct, close, saved, source, onCapture }: {
  excerpt: Excerpt; direct: boolean; close: () => void; saved: (location: string) => void;
  source: string; onCapture: CaptureExcerpt;
}) {
  const popup = useRef<HTMLDivElement>(null);
  const origin = useRef(document.activeElement instanceof HTMLTextAreaElement ? {
    field: document.activeElement,
    start: document.activeElement.selectionStart,
    end: document.activeElement.selectionEnd,
    direction: document.activeElement.selectionDirection,
    scrollTop: document.activeElement.scrollTop,
  } : undefined);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [targets, setTargets] = useState<CaptureTarget[]>();
  const [decisionId, setDecisionId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [parentId, setParentId] = useState("");
  const [error, setError] = useState("");
  const target = targets?.find(item => item.id === decisionId);
  const branch = target?.branches.find(item => item.id === branchId);

  useEffect(() => () => {
    const previous = origin.current;
    if (!previous?.field.isConnected) return;
    previous.field.focus({ preventScroll: true });
    previous.field.setSelectionRange(previous.start, previous.end, previous.direction);
    previous.field.scrollTop = previous.scrollTop;
  }, []);

  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (!saving.current && !popup.current?.contains(event.target as Node)) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving.current) close();
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [close]);

  const load = useCallback(async () => {
    setError("");
    try {
      const items = await listCaptureTargets();
      setTargets(items);
      if (items.length === 1) setDecisionId(items[0]!.id);
    } catch {
      setError("无法读取事件视界，请重试。");
    }
  }, []);
  useEffect(() => { if (direct) void load(); }, [direct, load]);

  async function save() {
    if (!target || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    const words = Array.from(excerpt.text.replace(/\s+/g, " "));
    const title = words.slice(0, 48).join("") + (words.length > 48 ? "…" : "");
    try {
      await onCapture(target.id, branchId, parentId, {
        id: crypto.randomUUID(), title, detail: excerpt.text, source, url: excerpt.url,
      });
      saved([target.topic, branch?.name ?? "待整理", branch?.entries.find(item => item.id === parentId)?.title].filter(Boolean).join(" / "));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存失败，请重试。");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return createPortal(<div ref={popup} data-event-capture-menu role="dialog" aria-label="添加到事件视界"
    className="fixed z-[100] max-h-[calc(100dvh-1rem)] w-72 max-w-[calc(100vw-1rem)] space-y-2 overflow-auto rounded border border-border bg-card p-3 shadow-xl"
    style={{ left: Math.max(8, Math.min(excerpt.x, window.innerWidth - 296)), top: Math.max(8, Math.min(excerpt.y, window.innerHeight - 350)) }}>
    {targets === undefined ? <>
      <button autoFocus className={button + " w-full text-left"} type="button" onClick={() => void load()}>添加到事件视界 →</button>
      <button className={button + " w-full text-left"} type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(excerpt.text); close(); }
        catch { setError("复制失败，可用键盘快捷键复制选中文字。"); }
      }}>复制选中文字</button>
    </>
      : targets.length === 0 ? <p className="text-sm">请先在投研工作台创建一个事件视界主题。</p>
      : <form className="space-y-2" onSubmit={event => { event.preventDefault(); void save(); }}>
        <label className="block text-xs">主题
          <select autoFocus className={field} required value={decisionId} disabled={busy} onChange={event => {
            setDecisionId(event.currentTarget.value); setBranchId(""); setParentId("");
          }}>
            <option value="">选择主题</option>
            {targets.map(item => <option key={item.id} value={item.id}>
              {item.topic}{targets.some(other => other.id !== item.id && other.topic === item.topic) ? ` · ${item.title}` : ""}
            </option>)}
          </select>
        </label>
        {target && <label className="block text-xs">分支
          <select className={field} value={branchId} disabled={busy} onChange={event => {
            setBranchId(event.currentTarget.value); setParentId("");
          }}>
            <option value="">待整理（默认）</option>
            {target.branches.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>}
        {!!branch?.entries.length && <label className="block text-xs">放到条目下（可选）
          <select className={field} value={parentId} disabled={busy} onChange={event => setParentId(event.currentTarget.value)}>
            <option value="">直接放在分支下</option>
            {branch.entries.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </label>}
        <button className={button + " text-primary"} type="submit" disabled={!target || busy}>{busy ? "保存中…" : "添加摘录"}</button>
        <button className={button + " ml-2"} type="button" disabled={busy} onClick={close}>取消</button>
      </form>}
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
  </div>, document.body);
}

function readExcerpt(root: HTMLElement | null, editable?: EventTarget | null): Excerpt | undefined {
  if (root && editable instanceof HTMLTextAreaElement && root.contains(editable)) {
    const text = editable.value.slice(editable.selectionStart, editable.selectionEnd).trim();
    if (!text) return;
    const bounds = editable.getBoundingClientRect();
    return { text, x: bounds.left, y: bounds.bottom, url: "" };
  }
  const selection = window.getSelection();
  if (!root || !selection?.rangeCount || selection.isCollapsed) return;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return;
  const text = selection.toString().trim();
  if (!text) return;
  const node = range.commonAncestorContainer;
  const element = node instanceof Element ? node : node.parentElement;
  const link = element?.closest("a[href]");
  const bounds = range.getBoundingClientRect();
  return { text, x: bounds.left, y: bounds.bottom, url: publicLink(link instanceof HTMLAnchorElement ? link.href : "") };
}

export function NewsCapture({ children, source = "资讯页摘录", className = "space-y-4 pb-6", onCapture = captureNewsExcerpt, contextMenuOnly = false }: {
  children: ReactNode; source?: string; className?: string; onCapture?: CaptureExcerpt; contextMenuOnly?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<Excerpt>();
  const [menu, setMenu] = useState<{ excerpt: Excerpt; direct: boolean }>();
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (contextMenuOnly) return;
    const syncSelection = () => setSelected(readExcerpt(root.current));
    const clearSelectionButton = () => setSelected(undefined);
    document.addEventListener("selectionchange", syncSelection);
    window.addEventListener("scroll", clearSelectionButton, true);
    return () => {
      document.removeEventListener("selectionchange", syncSelection);
      window.removeEventListener("scroll", clearSelectionButton, true);
    };
  }, [contextMenuOnly]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return <div ref={root} data-event-capture-root className={className} onContextMenuCapture={event => {
    if (event.target instanceof Element && event.target.closest('[data-event-capture-root]') !== root.current) return;
    const editable = contextMenuOnly && event.target instanceof HTMLTextAreaElement;
    if (!editable && event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable], [role='dialog']")) return;
    const excerpt = readExcerpt(root.current, editable ? event.target : undefined);
    if (!excerpt) return;
    event.preventDefault();
    setNotice("");
    setSelected(undefined);
    setMenu({ excerpt: { ...excerpt, x: event.clientX || excerpt.x, y: event.clientY || excerpt.y }, direct: false });
  }}>
    {children}
    {!contextMenuOnly && selected && !menu && createPortal(<button type="button"
      className={button + " fixed z-[99] bg-card text-primary shadow-md"}
      style={{ left: Math.max(8, Math.min(selected.x, window.innerWidth - 140)), top: Math.max(8, Math.min(selected.y + 8, window.innerHeight - 42)) }}
      onPointerDown={event => event.preventDefault()} onClick={() => {
        setNotice("");
        setMenu({ excerpt: selected, direct: true });
        setSelected(undefined);
      }}>添加到事件视界</button>, document.body)}
    {menu && <CaptureMenu excerpt={menu.excerpt} direct={menu.direct} source={source} onCapture={onCapture} close={() => setMenu(undefined)} saved={location => {
      setMenu(undefined);
      setNotice(`已添加到 ${location}`);
    }} />}
    {notice && createPortal(<p role="status" className="fixed bottom-4 right-4 z-[100] max-w-[calc(100vw-2rem)] break-words rounded border border-border bg-card px-3 py-2 text-sm shadow-xl">{notice}</p>, document.body)}
  </div>;
}
