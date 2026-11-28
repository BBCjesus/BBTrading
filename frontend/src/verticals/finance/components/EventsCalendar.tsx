import { useEffect, useState } from "react";
import { beijingDay, newsTime, type NewsItem } from "@/lib/newsHub";
import { newsJson } from "@/components/NewsHub";
import { calendarEntries, type CalendarEntry } from "@/data/calendarEntries";

const dayMs = 86_400_000;
const weekdays = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const dateKey = (timestamp: number) => new Date(timestamp).toISOString().slice(0, 10);
const weekdayIndex = (day: string) => (new Date(day + "T00:00:00Z").getUTCDay() + 6) % 7;
const shortDate = (day: string) => day.slice(5).replace("-", "/");
type CalendarArchive = { items: (NewsItem & { calendar_kind?: string })[]; lastSynced: number };

function syncedEntries(archive: CalendarArchive): CalendarEntry[] {
  return archive.items.flatMap(item => {
    if (item.calendar_kind !== "data" && item.calendar_kind !== "event") return [];
    const value = item.actual;
    const numbers = [item.forecast != null && "预期 " + item.forecast, item.previous != null && "前值 " + item.previous]
      .filter(Boolean).join(" · ");
    return [{
      id: item.id, day: item.time.slice(0, 10), time: item.time.slice(11, 16),
      kind: item.calendar_kind, title: item.title, region: item.country ?? "", source: item.source, url: item.url,
      result: value == null || value === "" ? undefined : String(value) + (item.unit ?? ""),
      detail: numbers || undefined,
    }];
  });
}

function CalendarCard({ entry }: { entry: CalendarEntry }) {
  const elapsed = entry.day < beijingDay() || (entry.time && Date.parse(entry.day + "T" + entry.time + ":00+08:00") <= Date.now());
  const status = entry.result ? (entry.kind === "data" ? "已公布" : "已发生") : elapsed ? "待核实" : "待开始";
  return <details className={entry.kind === "data" ? "rounded bg-sky-500/10 px-2 py-2" : "rounded bg-orange-500/10 px-2 py-2"}>
    <summary className="cursor-pointer break-words text-sm">
      <span className="mr-2 font-mono text-xs text-muted-foreground">{entry.time ?? (entry.result ? "时间未列" : "仅日期")}</span>
      {entry.title}
      <span className="ml-2 inline-block text-xs text-muted-foreground">{status}</span>
    </summary>
    <div className="mt-2 space-y-1 pl-3 text-xs leading-5">
      {entry.detail && <p>{entry.detail}</p>}
      {entry.result && <p>实际 {entry.result}</p>}
      <a href={entry.url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">{entry.source} ↗</a>
    </div>
  </details>;
}

export function EventsCalendar() {
  const today = beijingDay();
  const [week, setWeek] = useState(0);
  const [query, setQuery] = useState("");
  const [archive, setArchive] = useState<CalendarArchive>({ items: [], lastSynced: 0 });
  const [syncError, setSyncError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => void newsJson<CalendarArchive>("/api/news-hub/archive?mode=calendar", controller.signal)
      .then(value => { if (!controller.signal.aborted) { setArchive(value); setSyncError(false); } })
      .catch(() => { if (!controller.signal.aborted) setSyncError(true); });
    refresh();
    const timer = setInterval(refresh, 60_000);
    return () => { controller.abort(); clearInterval(timer); };
  }, []);
  const todayUtc = Date.parse(today + "T00:00:00Z");
  const weekday = weekdayIndex(today);
  const start = todayUtc + (week * 7 - weekday) * dayMs;
  const days = weekdays.map((_, index) => dateKey(start + index * dayMs));
  const term = query.trim().toLowerCase();
  const entriesByEvent = new Map<string, CalendarEntry>();
  for (const entry of [...calendarEntries, ...syncedEntries(archive)]) {
    const key = [entry.day, entry.time, entry.title.replace(/[\s\p{P}]/gu, "").toLowerCase()].join("|");
    const old = entriesByEvent.get(key);
    entriesByEvent.set(key, { ...entry, result: entry.result ?? old?.result, keywords: entry.keywords ?? old?.keywords });
  }
  const matches = [...entriesByEvent.values()].filter(entry =>
    (term || days.includes(entry.day)) && [entry.title, entry.region, entry.source, ...(entry.keywords ?? [])]
      .some(value => value.toLowerCase().includes(term)));
  const visibleDays = term ? [...new Set(matches.map(entry => entry.day))].sort() : days;

  return <section className="glass overflow-hidden" aria-label="重要财经日历">
    <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
      <h2 className="font-semibold">重要财经日历</h2>
      <span className="text-xs text-muted-foreground">北京时间 · 精选日程</span>
      <span className="text-xs text-muted-foreground">{syncError ? "暂时无法读取日历档案"
        : archive.lastSynced ? "上次同步 " + newsTime(new Date(archive.lastSynced).toISOString()) : "等待首次后台同步"}</span>
      {!term && <div className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" className="rounded border border-border px-2 py-1" onClick={() => setWeek(value => value - 1)}>上周</button>
        <span className="font-mono" aria-live="polite">{shortDate(days[0]!)}–{shortDate(days[6]!)}</span>
        <button type="button" className="rounded border border-border px-2 py-1" onClick={() => setWeek(value => value + 1)}>下周</button>
        {week !== 0 && <button type="button" className="text-primary" onClick={() => setWeek(0)}>回本周</button>}
      </div>}
      <input type="search" aria-label="搜索日历" placeholder="搜索日程，如 CPI、英伟达"
        className="min-w-0 rounded border border-border bg-background px-3 py-1.5 text-sm sm:ml-auto"
        value={query} onChange={event => setQuery(event.target.value)} />
    </header>
    <table className="w-full table-fixed text-left">
      <thead className="bg-muted/20 text-xs">
        <tr>
          <th scope="col" className="w-16 px-2 py-2 sm:w-24 sm:px-4">日期</th>
          <th scope="col" className="border-l border-border px-2 py-2 text-sky-400 sm:px-4">重要数据</th>
          <th scope="col" className="border-l border-border px-2 py-2 text-orange-400 sm:px-4">重要事件</th>
        </tr>
      </thead>
      <tbody>
        {visibleDays.map(day => {
          const entries = matches.filter(entry => entry.day === day)
            .sort((a, b) => (a.time ?? "24:00").localeCompare(b.time ?? "24:00"));
          return <tr key={day} className="border-t border-border align-top">
            <th scope="row" className="px-2 py-3 text-sm sm:px-4">
              <div className={day === today ? "text-primary" : ""}>{shortDate(day)}</div>
              <div className="text-xs font-normal text-muted-foreground">{weekdays[weekdayIndex(day)]}{day === today && " · 今"}</div>
            </th>
            {(["data", "event"] as const).map(kind => <td key={kind} className="space-y-2 border-l border-border p-2 sm:px-4">
              {entries.filter(entry => entry.kind === kind).map(entry => <CalendarCard key={entry.id} entry={entry} />)}
            </td>)}
          </tr>;
        })}
      </tbody>
    </table>
    {matches.length === 0 && <p className="p-4 text-sm text-muted-foreground">{term ? "没有匹配的日程。" : "这周暂无收录的日程。"}</p>}
  </section>;
}
