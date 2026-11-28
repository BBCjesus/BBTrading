import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { AiComposer, AiMessages } from "../../../core/ai/AiMessages";
import { useAiChat } from "../../../core/ai/useAiChat";
import { PanelBottom } from "@/components/PanelBottom";
import { PanelDivider } from "@/components/PanelDivider";
import { useAiRuntime } from "@/hooks/useAiRuntime";
import { SUBSCRIPTION_MODELS } from "@/lib/ai-models";
import { resolveInvestmentAiMode, sendInvestmentAi, type AiModeChoice } from "@/lib/investmentAi";
import { INVESTMENT_LLM_KEY } from "@/lib/llmStore";
import { storageGet, storageSet } from "@/lib/storage";
import {
  changeEvidenceList, emptyHorizon, evidencePath, maxEntryDepth, moveEvidenceBetweenBranches, promoteEvidence, publicLink, reorderSiblings,
  type DropPosition,
  type EventBranch, type EventEvidence, type EventHorizon, type EvidenceMetadata,
} from "@/lib/eventHorizon";

const button = "rounded border border-border px-2.5 py-1.5 text-xs hover:border-primary disabled:opacity-50";
const field = "w-full rounded border border-border bg-background px-2.5 py-1.5 text-sm outline-none focus:border-primary";
const node = button + " max-w-[10rem] shrink-0 truncate bg-card text-left aria-pressed:border-primary aria-pressed:bg-primary/10";
const mapRow = "relative flex min-h-12 items-center before:absolute before:inset-y-0 before:left-0 before:border-l before:border-border first:before:top-1/2 last:before:bottom-1/2";

// The workspace remounts the map when switching decision cards.
let copiedNodes: { branches: EventBranch[]; entries: EventEvidence[] } | undefined;

function cloneEntry(entry: EventEvidence): EventEvidence {
  return { ...entry, id: crypto.randomUUID(), children: entry.children?.map(cloneEntry) };
}

function entryDepth(entry: EventEvidence): number {
  return 1 + Math.max(0, ...(entry.children ?? []).map(entryDepth));
}

type SortNode = { group: string; id: string };

function MapTitle({ title, selected, className, limit = 120, select, rename, remove, add, sort, width, height, resize, zoom }: {
  width?: number;
  height?: number;
  resize: (size: { nodeWidth?: number; nodeHeight?: number }) => void;
  zoom: number;
  title: string;
  selected: boolean;
  className: string;
  limit?: number;
  select: () => void;
  rename: (title: string) => void;
  remove: () => void;
  add?: () => void;
  sort?: SortNode;
}) {
  const [editing, setEditing] = useState(false);
  const cancel = useRef(false);
  const restoreFocus = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [previewWidth, setPreviewWidth] = useState<number>();
  const [previewHeight, setPreviewHeight] = useState<number>();
  const sizing = useRef<{ x: number; y: number; width: number; height: number } | null>(null);
  const nodeStyle = { width: previewWidth ?? width, minHeight: previewHeight ?? height, maxWidth: previewWidth !== undefined || width !== undefined ? "none" : undefined };
  useEffect(() => {
    if (!editing && restoreFocus.current) {
      restoreFocus.current = false;
      trigger.current?.focus();
    }
  }, [editing]);

  return editing ? <textarea autoFocus aria-label="修改节点标题" rows={3} maxLength={limit} defaultValue={title}
    style={nodeStyle} className={className + " w-40 resize-none select-text whitespace-pre-wrap break-words outline-none ring-1 ring-primary"}
    onFocus={event => event.currentTarget.select()}
    onBlur={event => {
      const next = event.currentTarget.value.trim();
      if (!cancel.current && next && next !== title) rename(next);
      setEditing(false);
    }}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing || (event.key !== "Escape" && (event.key !== "Enter" || event.shiftKey))) return;
      event.preventDefault();
      cancel.current = event.key === "Escape";
      restoreFocus.current = true;
      event.currentTarget.blur();
    }} /> : <span className="relative inline-flex shrink-0">
    <button ref={trigger} style={nodeStyle} type="button" title={title} aria-pressed={selected}
    data-sort-id={sort?.id} data-sort-group={sort?.group} className={className + (title.includes("\n") || height !== undefined ? " whitespace-pre-wrap break-words" : "")} onClick={select} onDoubleClick={() => { cancel.current = false; setEditing(true); }}
    onKeyDown={event => {
      if (event.key === "Tab" && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey && selected && add) {
        event.preventDefault();
        add();
        return;
      }
      if (event.key !== "Delete" || !selected) return;
      event.preventDefault();
      if (!event.repeat) remove();
    }}>{title.includes("\n") ? <span className="block whitespace-pre-wrap break-words">{title}</span> : title}</button>
    {(["width", "height"] as const).map(axis => <span key={axis} role="separator"
      aria-orientation={axis === "width" ? "vertical" : "horizontal"}
      aria-label={axis === "width" ? "调整节点宽度" : "调整节点高度"}
      title={axis === "width" ? "左右拖动调整节点宽度" : "上下拖动调整节点高度"} tabIndex={0}
      className={"absolute z-10 touch-none rounded hover:bg-primary/60 focus:bg-primary/60 " +
        (axis === "width" ? "inset-y-1 -right-1 w-2 cursor-col-resize" : "inset-x-1 -bottom-1 h-2 cursor-row-resize")}
      onPointerDown={event => {
        event.stopPropagation();
        if (event.button !== 0 || !trigger.current) return;
        event.preventDefault();
        const bounds = trigger.current.getBoundingClientRect();
        sizing.current = { x: event.clientX, y: event.clientY, width: bounds.width / zoom, height: bounds.height / zoom };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        event.stopPropagation();
        const start = sizing.current;
        if (!start) return;
        if (axis === "width") setPreviewWidth(Math.max(48, Math.round(start.width + (event.clientX - start.x) / zoom)));
        else setPreviewHeight(Math.max(30, Math.round(start.height + (event.clientY - start.y) / zoom)));
      }}
      onPointerUp={event => {
        event.stopPropagation();
        const start = sizing.current;
        if (!start) return;
        sizing.current = null;
        resize(axis === "width"
          ? { nodeWidth: Math.max(48, Math.round(start.width + (event.clientX - start.x) / zoom)) }
          : { nodeHeight: Math.max(30, Math.round(start.height + (event.clientY - start.y) / zoom)) });
        setPreviewWidth(undefined); setPreviewHeight(undefined);
      }}
      onLostPointerCapture={() => { sizing.current = null; setPreviewWidth(undefined); setPreviewHeight(undefined); }}
      onClick={event => event.stopPropagation()}
      onDoubleClick={event => event.stopPropagation()}
      onKeyDown={event => {
        const keys = axis === "width" ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
        if (!keys.includes(event.key) || !trigger.current) return;
        event.preventDefault();
        event.stopPropagation();
        const bounds = trigger.current.getBoundingClientRect();
        const delta = event.key === keys[0] ? -16 : 16;
        resize(axis === "width" ? { nodeWidth: Math.max(48, Math.round(bounds.width / zoom + delta)) }
          : { nodeHeight: Math.max(30, Math.round(bounds.height / zoom + delta)) });
      }} />)}
    </span>;
}

function EventMap({ value, branchId, entryId, select, rename, resize, remove, addBranch, addEntry, addChild, reorder, copy, paste }: {
  resize: (size: { nodeWidth?: number; nodeHeight?: number }, branchId?: string, entryId?: string, parentId?: string) => void;
  value: EventHorizon;
  branchId: string;
  entryId: string;
  select: (branchId: string, entryId?: string, parentId?: string) => void;
  rename: (title: string, branchId?: string, entryId?: string, parentId?: string) => void;
  remove: () => void;
  addBranch: () => void;
  addEntry: (branchId: string) => void;
  addChild: (branchId: string, parentId: string) => void;
  reorder: (group: string, from: string, to: string, position: DropPosition, destination: string) => void;
  copy: (ids?: ReadonlySet<string>) => boolean;
  paste: () => boolean;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; left: number; top: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [boxMode, setBoxMode] = useState(false);
  const [boxed, setBoxed] = useState<Set<string>>(new Set());
  const boxStart = useRef<{ x: number; y: number } | null>(null);
  const [box, setBox] = useState<{ left: number; top: number; right: number; bottom: number }>();

  function boxAt(x: number, y: number) {
    const start = boxStart.current!;
    return { left: Math.min(start.x, x), top: Math.min(start.y, y), right: Math.max(start.x, x), bottom: Math.max(start.y, y) };
  }

  function copySelection() {
    return copy(boxed.size ? boxed : undefined);
  }
  const dragged = useRef<(SortNode & { title: string; pointer: number; x: number; y: number; active: boolean }) | null>(null);
  const [dragPreview, setDragPreview] = useState<{ id: string; title: string; x: number; y: number }>();
  const [dropTarget, setDropTarget] = useState<{ id: string; position: DropPosition; branch: string }>();
  const highlighted = useRef<typeof dropTarget>(undefined);

  function clearDrop() {
    dragged.current = null;
    highlighted.current = undefined;
    setDragPreview(undefined);
    setDropTarget(undefined);
  }

  function targetAt(x: number, y: number, source: SortNode) {
    const canvas = viewport.current;
    if (!canvas) return;
    const hit = document.elementFromPoint(x, y);
    if (!hit || !canvas.contains(hit)) return;
    const buttonHit = hit.closest<HTMLButtonElement>("[data-sort-id]");
    if (buttonHit?.dataset.sortId === source.id) return;
    let closest: typeof dropTarget;
    let bestDistance = 33;
    for (const button of canvas.querySelectorAll<HTMLButtonElement>("[data-sort-id]")) {
      const id = button.dataset.sortId;
      const group = button.dataset.sortGroup ?? "";
      const branchTarget = Boolean(source.group && !group);
      if (!id || id === source.id || (!source.group && group)) continue;
      const destination = branchTarget ? id : group;
      const rect = button.getBoundingClientRect();
      const toRight = Boolean(source.group && x >= rect.right - Math.min(16, rect.width / 4)
        && y >= rect.top && y <= rect.bottom);
      const dx = Math.max(rect.left - x, x - rect.right, 0);
      const dy = Math.max(rect.top - y, y - rect.bottom, 0);
      const distance = Math.hypot(dx, dy);
      if (distance >= Math.min(bestDistance, toRight ? 33 : 17)) continue;
      const position = toRight ? "child" : y >= rect.top + rect.height / 2 ? "after" : "before";
      if (source.group && !(branchTarget && position !== "child") && moveEvidenceBetweenBranches(value.branches, source.group, source.id,
        destination, branchTarget ? "" : id, position) === value.branches) continue;
      bestDistance = distance;
      closest = { id, position, branch: destination };
    }
    return closest;
  }

  function dropStyle(id: string) {
    if (boxed.has(id)) return " ring-2 ring-primary";
    if (dragPreview?.id === id) return " opacity-50";
    if (dropTarget?.id !== id) return "";
    if (dropTarget.position === "child") return " ring-2 ring-primary";
    return dropTarget.position === "after" ? " border-b-primary" : " border-t-primary";
  }

  function renderEntries(entries: EventEvidence[], branch: EventBranch, parent = "", depth = 1) {
    return entries.map(entry => {
      const selected = entryId === entry.id;
      const add = depth < maxEntryDepth ? () => addChild(branch.id, entry.id) : undefined;
      return <div className={mapRow} key={entry.id}>
        <div aria-hidden className="w-5 shrink-0 border-t border-border" />
        <div className="flex shrink-0 items-center gap-1">
          <MapTitle className={node + dropStyle(entry.id)} title={entry.title} selected={selected} add={add}
            width={entry.nodeWidth} height={entry.nodeHeight} zoom={zoom} resize={width => resize(width, branch.id, entry.id, parent)}
            sort={{ group: branch.id, id: entry.id }} select={() => select(branch.id, entry.id)}
            rename={title => rename(title, branch.id, entry.id, parent)} remove={remove} />
          {selected && add && <button type="button" className={button} title="添加子条目"
            aria-label={`在「${entry.title}」下添加子条目`} onClick={add}>+</button>}
        </div>
        {!!entry.children?.length && <>
          <div aria-hidden className="w-5 shrink-0 border-t border-border" />
          <div className="flex flex-col py-1">{renderEntries(entry.children, branch, entry.id, depth + 1)}</div>
        </>}
      </div>;
    });
  }

  function zoomBy(factor: number) {
    setZoom(current => Math.min(1.8, Math.max(0.5, Math.round(current * factor * 100) / 100)));
  }

  return <div className="flex min-h-0 min-w-0 flex-col">
    <div className="mb-2 flex shrink-0 flex-wrap items-center gap-2">
      <button type="button" className={button} aria-label="缩小导图" disabled={zoom <= 0.5} onClick={() => zoomBy(1 / 1.2)}>−</button>
      <button type="button" className={button} aria-label="放大导图" disabled={zoom >= 1.8} onClick={() => zoomBy(1.2)}>+</button>
      <button type="button" className={button} onClick={() => { setZoom(1); viewport.current?.scrollTo(0, 0); }}>重置视图</button>
      <span className="text-xs text-muted-foreground">{Math.round(zoom * 100)}% · 拖动画布移动</span>
      <button type="button" className={button} aria-pressed={boxMode} onClick={() => {
        setBoxMode(!boxMode);
        setBoxed(new Set());
      }}>{boxMode ? "退出框选" : "框选节点"}</button>
      <button type="button" className={button} disabled={boxMode ? !boxed.size : !branchId} onClick={copySelection}>
        {boxMode ? "复制选区" : "复制节点"}
      </button>
      <button type="button" className={button} disabled={!copiedNodes} onClick={paste}>粘贴节点</button>
    </div>
    <div ref={viewport} tabIndex={0} role="region" aria-label="事件视界导图"
      className="min-h-0 flex-[1_1_16rem] touch-none select-none overflow-auto rounded border border-border bg-muted/20 outline-none focus-visible:ring-1 focus-visible:ring-primary active:cursor-grabbing lg:rounded-r-none lg:border-r-0"
      onKeyDown={event => {
        if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.nativeEvent.isComposing) return;
        if ((event.target as HTMLElement).closest("input, textarea, [contenteditable]")) return;
        const key = event.key.toLowerCase();
        if (key === "c" && (!boxMode || boxed.size > 0) && copySelection() || key === "v" && paste()) event.preventDefault();
      }}
      onPointerDown={event => {
        if (event.button !== 0 || drag.current || dragged.current) return;
        if (boxMode) {
          if ((event.target as HTMLElement).closest("textarea, input")) return;
          event.preventDefault();
          event.currentTarget.focus({ preventScroll: true });
          event.currentTarget.setPointerCapture(event.pointerId);
          boxStart.current = { x: event.clientX, y: event.clientY };
          setBoxed(new Set());
          return;
        }
        const target = event.target as HTMLElement;
        const sortable = target.closest<HTMLButtonElement>("[data-sort-id]");
        if (sortable?.dataset.sortId) {
          dragged.current = {
            id: sortable.dataset.sortId, group: sortable.dataset.sortGroup ?? "",
            title: sortable.title, pointer: event.pointerId, x: event.clientX, y: event.clientY, active: false,
          };
          return;
        }
        if (target.closest("button, textarea")) return;
        const el = event.currentTarget;
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, left: el.scrollLeft, top: el.scrollTop };
        el.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        if (boxStart.current) {
          setBox(boxAt(event.clientX, event.clientY));
          return;
        }
        const source = dragged.current;
        if (source?.pointer === event.pointerId) {
          if (!source.active && Math.hypot(event.clientX - source.x, event.clientY - source.y) < 5) return;
          if (!source.active) {
            source.active = true;
            event.currentTarget.setPointerCapture(event.pointerId);
          }
          const target = targetAt(event.clientX, event.clientY, source);
          setDragPreview({ id: source.id, title: source.title, x: event.clientX, y: event.clientY });
          highlighted.current = target;
          setDropTarget(current => current?.id === target?.id && current?.position === target?.position ? current : target);
          return;
        }
        const start = drag.current;
        if (start?.id !== event.pointerId) return;
        event.currentTarget.scrollLeft = start.left + start.x - event.clientX;
        event.currentTarget.scrollTop = start.top + start.y - event.clientY;
      }}
      onPointerUp={event => {
        if (boxStart.current) {
          const area = boxAt(event.clientX, event.clientY);
          const ids = new Set<string>();
          for (const node of event.currentTarget.querySelectorAll<HTMLButtonElement>("[data-sort-id]")) {
            const bounds = node.getBoundingClientRect();
            const x = (bounds.left + bounds.right) / 2;
            const y = (bounds.top + bounds.bottom) / 2;
            if (node.dataset.sortId && x >= area.left && x <= area.right && y >= area.top && y <= area.bottom) ids.add(node.dataset.sortId);
          }
          boxStart.current = null;
          setBox(undefined);
          setBoxed(ids);
          return;
        }
        const source = dragged.current;
        if (source?.pointer !== event.pointerId) return;
        const target = source.active && (highlighted.current ?? targetAt(event.clientX, event.clientY, source));
        if (target) reorder(source.group, source.id, target.id, target.position, target.branch);
        clearDrop();
      }}
      onPointerLeave={() => { if (!dragged.current?.active) clearDrop(); }}
      onPointerCancel={clearDrop}
      onLostPointerCapture={event => {
        if (event.target !== event.currentTarget) return;
        drag.current = null;
        boxStart.current = null;
        setBox(undefined);
        clearDrop();
      }}>
      {box && createPortal(<div aria-hidden className="pointer-events-none fixed z-[100] border border-primary bg-primary/15"
        style={{ left: box.left, top: box.top, width: box.right - box.left, height: box.bottom - box.top }} />, document.body)}
      {dragPreview && createPortal(<div aria-hidden
        className="pointer-events-none fixed z-[100] max-w-[10rem] truncate rounded border border-primary bg-card px-2.5 py-1.5 text-xs shadow-lg"
        style={{ left: dragPreview.x + 12, top: dragPreview.y + 10 }}>
        {dragPreview.title}
      </div>, document.body)}
      <div style={{ zoom }} className="flex min-h-full w-max items-center p-5">
        <div className="flex shrink-0 items-center gap-1">
          <MapTitle title={value.topic} selected={!branchId} rename={rename} remove={remove} add={addBranch}
            width={value.nodeWidth} height={value.nodeHeight} zoom={zoom} resize={width => resize(width)}
            className={node + " border-primary/50 font-semibold"}
            select={() => select("")} />
          {!branchId && <button type="button" title="新建分支" aria-label="新建分支" className={button}
            onClick={addBranch}>+</button>}
        </div>
        {value.branches.length > 0 && <>
          <div aria-hidden className="w-5 border-t border-border" />
          <div className="flex flex-col">
            {value.branches.map(branch => <div className={mapRow} key={branch.id}>
              <div aria-hidden className="w-5 shrink-0 border-t border-border" />
              <div className="flex shrink-0 items-center gap-1">
                <MapTitle title={branch.name} selected={branchId === branch.id && !entryId} limit={80}
                  width={branch.nodeWidth} height={branch.nodeHeight} zoom={zoom} resize={width => resize(width, branch.id)}
                  className={node + " font-medium" + dropStyle(branch.id)} sort={{ group: "", id: branch.id }}
                  select={() => select(branch.id)} rename={title => rename(title, branch.id)} remove={remove}
                  add={() => addEntry(branch.id)} />
                {branchId === branch.id && !entryId && <button type="button" title="添加条目"
                  aria-label={`在「${branch.name}」下添加条目`} className={button} onClick={() => addEntry(branch.id)}>+</button>}
              </div>
              {branch.entries.length > 0 && <>
                <div aria-hidden className="w-5 shrink-0 border-t border-border" />
                <div className="flex flex-col py-1">
                  {renderEntries(branch.entries, branch)}
                </div>
              </>}
            </div>)}
          </div>
        </>}
      </div>
    </div>
  </div>;
}

function EvidenceSource({ entry }: { entry: EvidenceMetadata }) {
  const url = publicLink(entry.url ?? "");
  const metadata = [entry.date, entry.source, entry.provenance, entry.weak && "弱相关"].filter(Boolean).join(" · ");
  return (metadata || url) ? <p className="break-words text-xs text-muted-foreground">
      {metadata}{metadata && url && " · "}
      {url && <a href={url} target="_blank" rel="noreferrer" className="text-primary hover:underline">查看来源</a>}
    </p> : null;
}

function NewEvidenceForm({ save, close }: {
  save: (entry: EventEvidence) => void;
  close: () => void;
}) {
  const [error, setError] = useState("");
  return <form className="space-y-2 rounded border border-border p-3" onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const read = (key: string) => String(data.get(key) ?? "").trim();
    const title = read("title");
    if (!title) { setError("请输入条目标题。"); return; }
    save({
      id: crypto.randomUUID(), title, detail: read("detail"),
    });
  }}>
    <label className="block text-xs">标题<input autoFocus name="title" required maxLength={120} className={field} /></label>
    <label className="block text-xs">内容<textarea name="detail" maxLength={1200} rows={3} className={field} /></label>
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    <div className="flex justify-end gap-2 pt-1">
      <button type="submit" className="rounded border border-primary bg-primary/15 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/25">保存条目</button>
      <button type="button" className={button} onClick={close}>取消</button>
    </div>
  </form>;
}

function NodeContent({ detail, save, initialHeight, onResize }: {
  detail: string; save: (detail: string) => void; initialHeight?: number; onResize: (height: number) => void;
}) {
  const [draft, setDraft] = useState(detail);
  const contentBox = useRef<HTMLDivElement>(null);
  const [contentHeight, setContentHeight] = useState(initialHeight);
  const resizeContent = (height: number) => setContentHeight(Math.max(64, height));
  return <form className="space-y-2" onSubmit={event => {
    event.preventDefault();
    save(draft);
  }}>
    <div>
      <label className="block text-xs">内容
        <div ref={contentBox} style={{ height: contentHeight }} className="min-h-16">
          <textarea className={field + " block min-h-16 resize-none"} style={{ height: contentHeight == null ? undefined : "100%" }}
            rows={3} maxLength={Math.max(1200, detail.length)} value={draft}
            onChange={event => setDraft(event.currentTarget.value)} />
        </div>
      </label>
      <PanelBottom panel={contentBox} label="上下拖动调整内容框高度" onChange={resizeContent} onCommit={onResize} />
    </div>
    <div className="flex flex-wrap gap-2">
      <button type="submit" className={button + " text-primary"} disabled={draft === detail}>保存内容</button>
      <button type="button" className={button + " text-destructive"} disabled={!detail && !draft} onClick={() => {
        setDraft("");
        if (detail) save("");
      }}>删除内容</button>
    </div>
  </form>;
}

function NodeChat({ chatKey, context }: { chatKey: string; context: string }) {
  const modeKey = "event-horizon-ai-mode:" + chatKey;
  const [modeChoice, setModeChoice] = useState<AiModeChoice>(() => {
    const saved = storageGet(modeKey);
    return saved === "direct" || saved === "agent" ? saved : "auto";
  });
  useEffect(() => { storageSet(modeKey, modeChoice); }, [modeKey, modeChoice]);
  const runtime = useAiRuntime(INVESTMENT_LLM_KEY);
  const source = runtime.config?.source;
  const subscription = SUBSCRIPTION_MODELS.find(item => item.provider === source?.provider);
  const subscriptionName = source?.provider === "cli-codex" ? "ChatGPT 订阅" : subscription?.name;
  const model = source?.model.trim();
  const title = subscriptionName
    ? model && model !== subscription?.id ? `${model} · ${subscriptionName}` : subscriptionName
    : model || "未接入投研 AI";
  const chat = useAiChat(chatKey, args => sendInvestmentAi(args, context));
  function sendQuestion(text: string) {
    void chat.submit(text, undefined, resolveInvestmentAiMode(text, modeChoice));
  }
  const messages = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = messages.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [chat.msgs, chat.loading]);

  return <section aria-label="AI 对话" className="min-w-0 rounded border border-border">
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
      <h3 className="text-sm font-semibold">AI 对话 <span className="ml-1 font-normal text-muted-foreground">· {title}</span></h3>
      {runtime.status !== "ok" && <Link to="/settings/ai?type=investment" className="text-xs text-primary hover:underline">配置投研 AI</Link>}
    </header>
    <div ref={messages} className="max-h-72 overflow-auto">
      {(chat.msgs.length > 0 || chat.err || chat.info) &&
        <AiMessages msgs={chat.msgs} loading={chat.loading} err={chat.err} info={chat.info} />}
    </div>
    <div className="flex items-center gap-2 border-t border-border px-3 py-1.5 text-[11px] text-muted-foreground">
      <label className="flex items-center gap-1.5">本轮模式
        <select aria-label="事件视界 AI 本轮模式" value={modeChoice} onChange={event => setModeChoice(event.currentTarget.value as AiModeChoice)}
          className="rounded border border-blue-500/70 bg-background px-2 py-1 text-xs text-blue-300 outline-none focus-visible:ring-1 focus-visible:ring-blue-400">
          <option value="auto">自动</option><option value="direct">模型直答</option><option value="agent">Agent 检索</option>
        </select>
      </label>
      <span>自动：分析当前节点直答，查最新资料时用 Agent。</span>
    </div>
    <AiComposer placeholder={runtime.status === "ok" ? "输入相关问题，回车发送" : "请先接入投研 AI"}
      disabled={runtime.status !== "ok" || chat.loading} onSend={sendQuestion} onStop={chat.loading ? chat.abort : undefined} />
  </section>;
}


export function EventHorizonPanel({ value = emptyHorizon, initialHeight, initialMapWidth = 60, onResize, onMapResize, contentHeights, onContentResize, update: persist }: {
  value?: EventHorizon;
  initialHeight?: number;
  initialMapWidth?: number;
  onResize: (height: number) => void;
  onMapResize: (width: number) => void;
  contentHeights?: Record<string, number>;
  onContentResize: (node: string, height: number) => void;
  update: (change: (current?: EventHorizon) => EventHorizon) => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(initialHeight);
  const [mapWidth, setMapWidth] = useState(initialMapWidth);
  const [selected, setSelected] = useState("");
  const [entryId, setEntryId] = useState("");
  const [previous, setPrevious] = useState<{ value: EventHorizon; branchId: string; entryId: string }>();
  const [mode, setMode] = useState<"add-branch" | "add-child" | "add-entry" | null>(null);
  const branch = value.branches.find(item => item.id === selected);
  const path = branch ? evidencePath(branch.entries, entryId) : [];
  const entry = path.at(-1);
  const parent = path.at(-2);
  const parentId = parent?.id ?? "";
  const [clipboardNotice, setClipboardNotice] = useState("");
  const topic = value.topic.trim();
  const columns = `minmax(0,${mapWidth}fr) 1px minmax(0,${100 - mapWidth}fr)`;

  function update(change: (current?: EventHorizon) => EventHorizon) {
    const next = change(value);
    if (next === value) return;
    setPrevious({ value, branchId: selected, entryId });
    persist(() => next);
  }

  function undo() {
    if (!previous) return;
    persist(() => previous.value);
    select(previous.branchId, previous.entryId);
    setPrevious(undefined);
    panel.current?.focus({ preventScroll: true });
  }

  function changeBranch(id: string, change: (branch: EventBranch) => EventBranch) {
    update((current = emptyHorizon) => ({
      ...current, branches: current.branches.map(item => item.id === id ? change(item) : item),
    }));
  }

  function select(branchId: string, entryId = "") {
    setSelected(branchId);
    setEntryId(entryId);
    setMode(null);
  }

  function changeEntries(branchId: string, parentId: string, change: (entries: EventEvidence[]) => EventEvidence[]) {
    changeBranch(branchId, current => ({
      ...current,
      entries: changeEvidenceList(current.entries, parentId, change),
    }));
  }

  function copyNode(ids?: ReadonlySet<string>) {
    const branches: EventBranch[] = [];
    const entries: EventEvidence[] = [];
    function collect(nodes: EventEvidence[]) {
      for (const node of nodes) {
        if (ids?.has(node.id)) entries.push(node);
        else if (node.children) collect(node.children);
      }
    }
    if (ids) {
      for (const node of value.branches) {
        if (ids.has(node.id)) branches.push(node);
        else collect(node.entries);
      }
    } else if (entry) entries.push(entry);
    else if (branch) branches.push(branch);
    const count = branches.length + entries.length;
    if (!count) return false;
    copiedNodes = { branches, entries };
    setClipboardNotice(`已复制 ${count} 组节点及其子节点，可切换决策卡粘贴`);
    return true;
  }

  function pasteNode() {
    if (!copiedNodes) return false;
    if (copiedNodes.entries.some(node => path.length + entryDepth(node) > maxEntryDepth)) {
      setClipboardNotice("粘贴后会超过六层，请选择更靠左的节点。");
      return true;
    }
    const branches = copiedNodes.branches.map(node => ({ ...node, id: crypto.randomUUID(), entries: node.entries.map(cloneEntry) }));
    const entries = copiedNodes.entries.map(cloneEntry);
    const destination = branch ?? value.branches.find(node => node.name === "待整理");
    const fallback = { id: crypto.randomUUID(), name: "待整理", entries };
    update((current = emptyHorizon) => ({
      ...current,
      branches: [
        ...current.branches.map(node => entries.length && node.id === destination?.id
          ? { ...node, entries: changeEvidenceList(node.entries, entry?.id ?? "", siblings => [...siblings, ...entries]) } : node),
        ...branches,
        ...(!destination && entries.length ? [fallback] : []),
      ],
    }));
    if (entries[0]) select(destination?.id ?? fallback.id, entries[0].id);
    else if (branches[0]) select(branches[0].id);
    setClipboardNotice("已粘贴到当前导图");
    return true;
  }

  function promote(group: string, from: string, anchor = group, after = true) {
    if (promoteEvidence(value.branches, group, from, anchor, after) === value.branches) return;
    update((current = emptyHorizon) => ({
      ...current, branches: promoteEvidence(current.branches, group, from, anchor, after),
    }));
    select(from);
  }

  function reorder(group: string, from: string, to: string, position: DropPosition, destination: string) {
    if (group) {
      if (to === destination && position !== "child") {
        promote(group, from, to, position === "after");
        return;
      }
      const target = to === destination ? "" : to;
      if (moveEvidenceBetweenBranches(value.branches, group, from, destination, target, position) === value.branches) return;
      update((current = emptyHorizon) => ({
        ...current, branches: moveEvidenceBetweenBranches(current.branches, group, from, destination, target, position),
      }));
      select(destination, from);
    } else {
      update((current = emptyHorizon) => ({ ...current, branches: reorderSiblings(current.branches, from, to, position === "after") }));
    }
  }

  function renameNode(title: string, branchId = "", entryId = "", parentId = "") {
    if (entryId) {
      changeEntries(branchId, parentId, entries => entries.map(item => item.id === entryId ? { ...item, title } : item));
    } else if (branchId) {
      changeBranch(branchId, current => ({ ...current, name: title }));
    } else {
      update((current = emptyHorizon) => ({ ...current, topic: title }));
    }
  }

  function resizeNode(size: { nodeWidth?: number; nodeHeight?: number }, branchId = "", entryId = "", parentId = "") {
    if (entryId) changeEntries(branchId, parentId, entries => entries.map(item => item.id === entryId ? { ...item, ...size } : item));
    else if (branchId) changeBranch(branchId, branch => ({ ...branch, ...size }));
    else update((current = emptyHorizon) => ({ ...current, ...size }));
  }

  function removeNode() {
    if (branch && entry) {
      const scope = entry.children?.length ? "及其子条目" : "";
      if (!window.confirm(`删除条目「${entry.title}」${scope}？`)) return;
      panel.current?.focus({ preventScroll: true });
      changeEntries(branch.id, parentId, entries => entries.filter(item => item.id !== entry.id));
      select(branch.id, parentId);
      return;
    }
    const name = branch ? `分支「${branch.name}」` : `整个导图「${topic}」`;
    if (!window.confirm(`删除${name}及其中的所有节点？`)) return;
    panel.current?.focus({ preventScroll: true });
    update((current = emptyHorizon) => branch
      ? { ...current, branches: current.branches.filter(item => item.id !== branch.id) }
      : emptyHorizon);
    select("");
  }

  const editing = mode === "add-entry" || mode === "add-child";
  const chatKey = branch ? `event-horizon-${entry?.id ?? branch.id}` : "";
  const chatContext = branch ? "以下是用户在事件视界里选中的节点资料，仅供回答问题时参考。\n" + JSON.stringify({
    中心主题: topic, 分支: branch.name, 上级条目: parent?.title,
    当前条目: entry && { 标题: entry.title, 内容: entry.detail, 时间: entry.date, 来源: entry.source, 链接: entry.url },
  }) : "";

  return <div>
    <div ref={panel} role="region" tabIndex={-1} aria-label="事件视界" style={{ height }}
      onKeyDown={event => {
        if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== "z"
          || event.nativeEvent.isComposing || !previous
          || (event.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
        event.preventDefault();
        undo();
      }}
      className={`flex min-w-0 flex-col gap-3 overflow-auto rounded border border-border bg-card/30 p-3 ${topic ? "min-h-[17rem]" : "min-h-[7rem]"}`}>
      <div className="flex shrink-0 items-center gap-2">
        <h2 className="text-sm font-semibold">事件视界</h2>
        <button type="button" className={button} disabled={!previous} title="Ctrl+Z" onClick={undo}>撤销</button>
      </div>
      {clipboardNotice && <p role="status" className="shrink-0 break-words text-xs text-muted-foreground">{clipboardNotice}</p>}
      {!topic && <form className="flex shrink-0 items-end gap-2" onSubmit={event => {
        event.preventDefault();
        const topic = String(new FormData(event.currentTarget).get("topic") ?? "").trim();
        if (topic) update((current = emptyHorizon) => ({ ...current, topic }));
      }}>
        <label className="min-w-0 flex-1 text-xs">中心主题
          <input required name="topic" className={field} placeholder="例如 XAGUSDT 或美伊战争" maxLength={120} />
        </label>
        <button className={button + " shrink-0"} type="submit">创建导图</button>
      </form>}
      {topic && <div style={{ "--event-columns": columns } as CSSProperties}
        className={`grid flex-1 gap-3 lg:grid-cols-[var(--event-columns)] lg:gap-0 ${
          height == null ? "" : "min-h-0 grid-rows-[minmax(8rem,1fr)_minmax(6rem,1fr)] overflow-auto lg:grid-rows-[minmax(0,1fr)]"
        }`}>
        <EventMap value={value} branchId={branch?.id ?? ""} entryId={entry?.id ?? ""} select={select} rename={renameNode} resize={resizeNode} remove={removeNode} reorder={reorder}
          copy={copyNode} paste={pasteNode}
          addBranch={() => setMode("add-branch")} addEntry={branchId => {
            select(branchId);
            setMode("add-entry");
          }} addChild={(branchId, parentId) => {
            select(branchId, parentId);
            setMode("add-child");
          }} />
        <PanelDivider vertical value={mapWidth} label="调整导图和详情宽度"
          className="hidden lg:block" onChange={setMapWidth} onCommit={onMapResize} />
        <div key={branch?.id ?? "topic"} className="min-h-0 min-w-0 space-y-3 overflow-auto rounded border border-border p-3 lg:rounded-l-none lg:border-l-0">
          {!branch && mode === "add-branch" && <form className="space-y-2" onSubmit={event => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const name = String(data.get("branch") ?? "").trim();
            if (!name) return;
            const detail = String(data.get("detail") ?? "");
            const item: EventBranch = { id: crypto.randomUUID(), name, detail, entries: [] };
            update((current = emptyHorizon) => ({ ...current, branches: [...current.branches, item] }));
            select(item.id);
          }}>
            <label className="block text-xs">分支名称<input autoFocus required maxLength={80} name="branch" className={field} placeholder="例如贵金属库存" /></label>
            <label className="block text-xs">内容<textarea name="detail" className={field} rows={3} maxLength={1200} /></label>
            <div className="flex gap-2">
              <button className={button} type="submit">保存分支</button>
              <button className={button} type="button" onClick={() => setMode(null)}>取消</button>
            </div>
          </form>}
          {!branch && mode !== "add-branch" && <>
            <form key={topic} className="space-y-2" onSubmit={event => {
              event.preventDefault();
              const name = String(new FormData(event.currentTarget).get("topic") ?? "").trim();
              if (name && name !== topic) update((current = emptyHorizon) => ({ ...current, topic: name }));
            }}>
              <label className="block text-xs">中心主题<textarea required name="topic" rows={Math.min(4, topic.split("\n").length)} defaultValue={topic} maxLength={120} className={field} /></label>
              <button className={button} type="submit">保存主题</button>
            </form>
            <NodeContent detail={value.detail ?? ""} save={detail => update((current = emptyHorizon) => ({ ...current, detail }))}
              initialHeight={contentHeights?.topic} onResize={height => onContentResize("topic", height)} />
          </>}
          {branch && !entry && !editing && <div className="space-y-3">
            <div className="flex items-end gap-2">
              <label className="min-w-0 flex-1 text-xs">分支名称<textarea aria-label="编辑分支名称" className={field} rows={Math.min(4, branch.name.split("\n").length)} maxLength={80} defaultValue={branch.name}
                onBlur={event => {
                  const name = event.currentTarget.value.trim() || "未命名分支";
                  if (name !== branch.name) changeBranch(branch.id, current => ({ ...current, name }));
                }} /></label>
              <button type="button" className={button + " shrink-0 text-destructive"} onClick={removeNode}>删除分支</button>
            </div>
            <NodeContent detail={branch.detail ?? ""} initialHeight={contentHeights?.[branch.id]}
              onResize={height => onContentResize(branch.id, height)}
              save={detail => changeBranch(branch.id, current => ({ ...current, detail }))} />
            <EvidenceSource entry={branch} />
          </div>}
          {branch && editing && <NewEvidenceForm key={mode} close={() => setMode(null)} save={saved => {
              const owner = mode === "add-child" ? entryId : parentId;
              changeEntries(branch.id, owner, entries => [...entries, saved]);
              select(branch.id, saved.id);
            }} />}
          {branch && entry && !editing && <div key={entry.id} className="space-y-3">
              <div className="flex items-end gap-2">
                <label className="min-w-0 flex-1 text-xs">标题
                  <textarea key={entry.title} className={field + " font-semibold"} rows={Math.min(4, entry.title.split("\n").length)} maxLength={120} defaultValue={entry.title}
                    onBlur={event => {
                      const title = event.currentTarget.value.trim() || entry.title;
                      event.currentTarget.value = title;
                      if (title !== entry.title) renameNode(title, branch.id, entry.id, parentId);
                    }}
                    onKeyDown={event => {
                      if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        event.currentTarget.blur();
                      }
                    }} />
                </label>
                <button type="button" className={button + " shrink-0"} onClick={() => promote(branch.id, entry.id)}>提升为分支</button>
                <button type="button" className={button + " shrink-0 text-destructive"} onClick={removeNode}>删除条目</button>
              </div>
              <hr className="border-border" />
              <NodeContent detail={entry.detail} initialHeight={contentHeights?.[entry.id]}
                onResize={height => onContentResize(entry.id, height)} save={detail => changeEntries(branch.id, parentId,
                entries => entries.map(item => item.id === entry.id ? { ...item, detail } : item))} />
              <EvidenceSource entry={entry} />
              {value.branches.length > 1 && <form className="flex items-end gap-2" onSubmit={event => {
                event.preventDefault();
                const destination = String(new FormData(event.currentTarget).get("branch") ?? "");
                if (!destination || destination === branch.id) return;
                update((current = emptyHorizon) => {
                  if (!current.branches.some(item => item.id === destination)) return current;
                  return { ...current, branches: current.branches.map(item => {
                    if (item.id === destination) return { ...item, entries: [...item.entries, entry] };
                    if (item.id !== branch.id) return item;
                    const entries = changeEvidenceList(item.entries, parentId, siblings => siblings.filter(child => child.id !== entry.id));
                    return { ...item, entries };
                  }) };
                });
                select(destination, entry.id);
              }}>
                <label className="min-w-0 flex-1 text-xs">移动到分支
                  <select className={field} name="branch" defaultValue="" required>
                    <option value="">选择分支</option>
                    {value.branches.filter(item => item.id !== branch.id).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <button type="submit" className={button}>移动</button>
              </form>}
          </div>}
          {chatKey && <NodeChat key={chatKey} chatKey={chatKey} context={chatContext} />}
        </div>
      </div>}
    </div>
    <PanelBottom panel={panel} label="调整事件视界区域高度" onChange={setHeight} onCommit={onResize} />
  </div>;
}
