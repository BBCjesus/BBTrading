import { useEffect, useRef, useState } from "react";
import type { Decision } from "@/lib/decisionWorkspace";
import { compactMarkdownPreviewClassName, MarkdownEditor } from "./MarkdownEditor";
import { NewsCapture, type CaptureExcerpt } from "./NewsCapture";

type CalendarEvent = NonNullable<Decision["calendarEvents"]>[number];
const levels = {
  highest: { label: "最高", color: "bg-red-400/15 text-red-600 dark:text-red-300" },
  high: { label: "高", color: "bg-orange-400/15 text-orange-600 dark:text-orange-300" },
  medium: { label: "中", color: "bg-sky-400/15 text-sky-600 dark:text-sky-300" },
  low: { label: "低", color: "bg-muted text-muted-foreground" },
};
const levelOrder = Object.keys(levels) as CalendarEvent["priority"][];
const button = "rounded border border-border px-2 py-1 text-xs hover:border-primary";
const field = "min-w-0 rounded border border-border bg-background px-2 py-1 text-sm outline-none focus:border-primary";
function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function label(date: string) {
  return new Date(date + "T12:00:00").toLocaleDateString("zh-CN", { month: "long", day: "numeric", weekday: "short" });
}

export function DecisionCalendar({ events, onChange, reveal, onCapture }: { events: CalendarEvent[]; onChange: (events: CalendarEvent[]) => void; reveal?: { date: string; request: number }; onCapture?: CaptureExcerpt }) {
  const panel = useRef<HTMLElement>(null);
  const [period, setPeriod] = useState<"month" | "week">("month");
  const [anchor, setAnchor] = useState(() => reveal?.date ?? dateKey(new Date()));
  const [editing, setEditing] = useState<string>();
  const [query, setQuery] = useState("");
  const [allDates, setAllDates] = useState(Boolean(reveal));
  const [priority, setPriority] = useState("");
  useEffect(() => {
    if (!reveal) return;
    setAnchor(reveal.date);
    setPeriod("month");
    setAllDates(true);
    setQuery("");
    setPriority("");
    setEditing(undefined);
    panel.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [reveal]);
  const start = new Date(anchor + "T12:00:00");
  if (period === "month") start.setDate(1);
  else start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  const end = new Date(start);
  if (period === "month") end.setMonth(end.getMonth() + 1);
  else end.setDate(end.getDate() + 7);
  const from = dateKey(start), until = dateKey(end);
  const last = new Date(end); last.setDate(last.getDate() - 1);
  const visible = events.filter(event => (allDates || (event.date >= from && event.date < until))
    && (!priority || event.priority === priority)
    && (!query.trim() || `${event.title} ${event.notes} ${event.date}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())))
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  const ranked = [...visible].sort((a, b) => levelOrder.indexOf(a.priority) - levelOrder.indexOf(b.priority) || a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  function move(amount: number) {
    const next = new Date(start);
    if (period === "month") next.setMonth(next.getMonth() + amount);
    else next.setDate(next.getDate() + amount * 7);
    setAnchor(dateKey(next));
  }
  function patch(id: string, change: Partial<CalendarEvent>) {
    onChange(events.map(event => event.id === id ? { ...event, ...change } : event));
  }
  function remove(event: CalendarEvent) {
    if (window.confirm("删除这条日历事件及其备注？")) onChange(events.filter(item => item.id !== event.id));
  }
  function add() {
    const id = crypto.randomUUID();
    const today = dateKey(new Date());
    onChange([...events, { id, date: today >= from && today < until ? today : from, time: "", title: "", priority: "medium", notes: "" }]);
    setEditing(id);
  }
  return <section ref={panel} className="scroll-mt-4 rounded border border-border bg-card/30" aria-label="日历关注">
    <header className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
      <h2 className="mr-auto text-sm font-semibold">日历关注</h2>
      <div className="flex gap-1" aria-label="日历周期">
        {(["month", "week"] as const).map(value => <button key={value} type="button" aria-pressed={period === value}
          className={button + " aria-pressed:border-primary aria-pressed:text-primary"} onClick={() => setPeriod(value)}>{value === "month" ? "月" : "周"}</button>)}
      </div>
      <button type="button" className={button} onClick={() => move(-1)} aria-label="上一期">上一期</button>
      <span className="text-sm">{period === "month" ? `${start.getFullYear()}年${start.getMonth() + 1}月` : `${from} — ${dateKey(last)}`}</span>
      <button type="button" className={button} onClick={() => move(1)} aria-label="下一期">下一期</button>
      <button type="button" className={button} onClick={() => setAnchor(dateKey(new Date()))}>今天</button>
      <button type="button" className={button} onClick={add}>＋ 添加事件</button>
    </header>
    <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
      <input type="search" aria-label="搜索日历事件" placeholder="搜索事件或备注" className={field} value={query} onChange={e => setQuery(e.target.value)} />
      <select aria-label="筛选关注等级" className={field} value={priority} onChange={e => setPriority(e.target.value)}>
        <option value="">全部等级</option>{levelOrder.map(level => <option key={level} value={level}>{levels[level].label}</option>)}
      </select>
      <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={allDates} onChange={e => setAllDates(e.target.checked)} />跨月查询</label>
      <label className="flex items-center gap-1 text-xs">跳至日期 <input type="date" aria-label="跳至日历日期" className={field} value={anchor} onChange={e => {
        if (e.target.value) { setAnchor(e.target.value); setAllDates(false); }
      }} /></label>
      <span className="text-xs text-muted-foreground">显示 {visible.length} / 共 {events.length} 项</span>
    </div>
    <NewsCapture contextMenuOnly source="日历关注摘录" className="grid min-w-0 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]" onCapture={onCapture}>
      <div className="min-w-0 p-3">
        <p className="mb-3 text-xs text-muted-foreground">时间均按北京时间填写 · 备注支持 Markdown 与 ==高亮=={'{blue}'} · 选中日历、备注（含编辑中）或关注等级文字后右键添加到事件视界</p>
        {!visible.length && <p className="py-6 text-sm text-muted-foreground">暂无匹配事件。可切换日期、跨月查询，或让下方投研 AI 整理事件日历后批量加入。</p>}
        <ol className="space-y-4">
          {visible.map((event, index) => <li key={event.id} className="flex min-w-0 gap-3">
            <span className="pt-1 text-xs text-muted-foreground">{index + 1}</span>
            <div className="min-w-0 flex-1 border-l border-border pl-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold">{label(event.date)} {event.time}</span>
                <span className={"rounded-full px-2 py-0.5 text-xs " + levels[event.priority].color}>{levels[event.priority].label}</span>
                <button type="button" className={button + " ml-auto"} onClick={() => setEditing(editing === event.id ? undefined : event.id)}>{editing === event.id ? "收起" : "编辑"}</button>
              </div>
              {editing === event.id ? <div className="mt-2 flex flex-wrap gap-2">
                <input type="date" aria-label="事件日期" className={field} value={event.date} onChange={e => { if (e.target.value) patch(event.id, { date: e.target.value }); }} />
                <input type="time" aria-label="事件时间（北京时间）" className={field} value={event.time} onChange={e => patch(event.id, { time: e.target.value })} />
                <select aria-label="事件关注等级" className={field} value={event.priority} onChange={e => patch(event.id, { priority: e.target.value as CalendarEvent["priority"] })}>
                  {levelOrder.map(level => <option key={level} value={level}>{levels[level].label}</option>)}
                </select>
                <button type="button" className={button + " text-destructive"} onClick={() => remove(event)}>删除</button>
                <input aria-label="事件名称" placeholder="事件名称" className={field + " w-full"} value={event.title} onChange={e => patch(event.id, { title: e.target.value })} />
              </div> : <p className="mt-2 break-words text-sm font-medium">{event.title || "未命名事件"}</p>}
              <div className="mt-2 flex min-h-20 flex-col rounded border border-border/60">
                {!event.notes && <span className="px-3 pt-2 text-xs text-muted-foreground">点击下方添加备注</span>}
                <MarkdownEditor label="日历事件备注" value={event.notes} onChange={notes => patch(event.id, { notes })} previewClassName={compactMarkdownPreviewClassName} />
              </div>
            </div>
          </li>)}
        </ol>
      </div>
      <aside className="min-w-0 border-t border-border p-3 lg:border-l lg:border-t-0" aria-label="本期关注等级">
        <h3 className="mb-3 text-sm font-semibold">{allDates ? "查询结果关注等级" : "本期关注等级"}</h3>
        <ul className="space-y-3">{ranked.map(event => <li key={event.id} className="flex items-center gap-2 text-sm">
          <span className="shrink-0 text-xs text-muted-foreground">{event.date.slice(5)}</span>
          <span className="min-w-0 flex-1 break-words">{event.title || "未命名事件"}</span>
          <span className={"shrink-0 rounded-full px-2 py-0.5 text-xs " + levels[event.priority].color}>{levels[event.priority].label}</span>
          <button type="button" className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-sm leading-none text-muted-foreground/60 hover:text-destructive focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary"
            title="删除事件" aria-label={`删除日历事件：${event.title || "未命名事件"}`} onClick={() => remove(event)}>×</button>
        </li>)}</ul>
      </aside>
    </NewsCapture>
  </section>;
}
