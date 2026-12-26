import { useSearchParams } from "react-router-dom";
import { EventsCalendar } from "@/components/EventsCalendar";
import { NewspaperDesk } from "@/components/NewspaperDesk";
import { NewsAiSearch } from "@/components/NewsAiSearch";
import { useState, type ReactNode } from "react";
import { Bookmark, Newspaper, Search } from "lucide-react";
import { NewsEntry, NewsState, useNews, useNewsSaved, useNewsWatch } from "@/components/NewsHub";
import { beijingDay, filterNews, newsTime, type NewsItem } from "@/lib/newsHub";

export function CalendarList({items}:{items:NewsItem[]}){return <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs"><thead className="border-y border-border bg-muted/15 text-[11px] text-muted-foreground"><tr>{["北京时间 / 地区","经济数据与事件","前值","预期","实际 / 状态"].map(t=><th key={t} className="px-4 py-3 font-normal">{t}</th>)}</tr></thead><tbody>{items.map(i=><tr key={i.id} className="border-b border-border/60"><td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">{newsTime(i.time)}<span className="mt-1 block font-sans">{i.country||"地区未提供"}</span></td><td className="max-w-sm px-4 py-3"><span className={i.important?"font-semibold text-primary":"font-medium"}>{i.title}</span><span className="mt-1 block text-[10px] text-muted-foreground">{i.source} · {i.period||"事件"}{i.unit?` · 单位：${i.unit}`:""}{i.important?" · 重要":""}</span></td><td className="px-4 py-3 font-mono">{i.previous??"—"}</td><td className="px-4 py-3 font-mono">{i.forecast??"—"}</td><td className="px-4 py-3 font-mono"><span className={i.actual!=null?"font-semibold text-foreground":"text-muted-foreground"}>{i.actual??(Date.parse(i.time)>Date.now()?"待公布":"未提供")}</span>{i.revised!=null&&<span className="block text-[10px] text-muted-foreground">修正前值：{i.revised}</span>}</td></tr>)}</tbody></table></div>;}


function uniqueItems(...lists: NewsItem[][]) {
  const byId = new Map<string, NewsItem>();
  for (const item of lists.flat()) byId.set(item.id, item);
  return [...byId.values()].sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
}

function ResearchSection({ title, empty, loading, error, children }: {
  title: string;
  empty: string;
  loading?: boolean;
  error?: string;
  children?: ReactNode;
}) {
  return <section className="glass min-w-0 overflow-hidden" aria-label={title}>
    <div className="workspace-panel-head"><h2>{title}</h2></div>
    {error && <p role="alert" className="px-4 py-2 text-xs text-warning">{error}</p>}
    {children || (!error && <p className="p-4 text-sm text-muted-foreground">
      {loading ? "正在获取资讯…" : empty}
    </p>)}
  </section>;
}

type Archive = "flash" | "saved";

export function News() {
  const [params, setParams] = useSearchParams();
  const selectedSection = params.get("section");
  const section = selectedSection === "paper" || selectedSection === "calendar" || selectedSection === "announcements" || selectedSection === "ai-search" ? selectedSection : "briefs";
  const [archive, setArchive] = useState<Archive | null>(null);
  const [query, setQuery] = useState("");
  const [symbol, setSymbol] = useState("");
  const [refresh, setRefresh] = useState(0);
  const day = beijingDay();
  const saved = useNewsSaved();
  const watch = useNewsWatch();
  const stocks = watch.items.filter(item => item.kind === "stock" && /^(?:(?:sh|sz|bj))?\d{6}$/.test(item.symbol)).map(item => ({ ...item, symbol: item.symbol.replace(/^(sh|sz|bj)/, "") }));
  const selected = stocks.find(item => item.symbol === symbol) ?? stocks[0];

  const flash = useNews(section === "briefs" || archive === "flash" ? {mode:"flash"} : null, refresh);
  const briefs = flash;
  const announcements = useNews(section === "announcements" && selected
    ? {mode:"watch",category:"announcements",symbol:selected.symbol}
    : null, refresh);
  const raw = flash.data?.items ?? [];
  const today = raw.filter(item => beijingDay(new Date(item.time)) === day);
  const pinned = today.filter(item => item.important).slice(0, 5);
  const pinnedIds = new Set(pinned.map(item => item.id));
  const additional = today.filter(item => !pinnedIds.has(item.id)).slice(0, 12);
  const company = uniqueItems(announcements.data?.items ?? [], saved.items)
    .filter(item => item.kind === "announcement" && item.symbol === selected?.symbol);
  const archiveItems = filterNews(archive === "saved" ? saved.items : raw, query, false);
  const entry = (item: NewsItem) => <NewsEntry key={item.id} item={item}
    saved={saved.items.some(value => value.id === item.id)} onSave={saved.toggle} />;

  function openArchive(next: Archive) {
    setArchive(archive === next ? null : next);
    setQuery("");
  }

  function openSection(next: "paper" | "briefs" | "calendar" | "announcements" | "ai-search") {
    const updated = new URLSearchParams(params);
    updated.set("section", next);
    setArchive(null);
    setQuery("");
    setParams(updated, { preventScrollReset: true });
  }

  return <div className="space-y-4 pb-6">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-semibold"><Newspaper className="h-5 w-5 text-primary" />投研资讯</h1>
        <p className="mt-1 text-xs text-muted-foreground">国内来源资讯 · 日历与自选公告按需获取 · 北京时间</p>
      </div>
      <div className="flex gap-2 text-xs">
        {(section === "briefs" || section === "announcements" || archive === "flash") && <button className="rounded border border-border px-3 py-2" onClick={() => setRefresh(value => value + 1)}>刷新资讯</button>}
        <button className="rounded border border-border px-3 py-2 aria-pressed:text-primary"
          aria-pressed={archive === "flash"} onClick={() => openArchive("flash")}>查阅原始快讯</button>
        <button className="flex items-center gap-1.5 rounded border border-border px-3 py-2 aria-pressed:text-primary"
          aria-pressed={archive === "saved"} onClick={() => openArchive("saved")}>
          <Bookmark className="h-3.5 w-3.5" />收藏 {saved.items.length}
        </button>
      </div>
    </header>
    <nav aria-label="投研资讯模块" className="flex flex-wrap gap-2">
      <button type="button" aria-pressed={!archive && section === "paper"} onClick={() => openSection("paper")}
        className="rounded-md border border-border px-4 py-2 text-sm hover:bg-muted/40 aria-pressed:border-primary aria-pressed:text-primary">报纸</button>
      <button type="button" aria-pressed={!archive && section === "briefs"} onClick={() => openSection("briefs")}
        className="rounded-md border border-border px-4 py-2 text-sm hover:bg-muted/40 aria-pressed:border-primary aria-pressed:text-primary">资讯</button>
      <button type="button" aria-pressed={!archive && section === "calendar"} onClick={() => openSection("calendar")}
        className="rounded-md border border-border px-4 py-2 text-sm hover:bg-muted/40 aria-pressed:border-primary aria-pressed:text-primary">日历</button>
      <button type="button" aria-pressed={!archive && section === "announcements"} onClick={() => openSection("announcements")}
        className="rounded-md border border-border px-4 py-2 text-sm hover:bg-muted/40 aria-pressed:border-primary aria-pressed:text-primary">自选公告</button>
      <button type="button" aria-pressed={!archive && section === "ai-search"} onClick={() => openSection("ai-search")}
        className="rounded-md border border-border px-4 py-2 text-sm hover:bg-muted/40 aria-pressed:border-primary aria-pressed:text-primary">资讯搜索</button>
    </nav>
    {section === "announcements" && !archive && <p className="text-xs text-muted-foreground">港股公告可前往 <a href="https://www.hkexnews.hk/index_c.htm" target="_blank" rel="noreferrer" className="text-primary underline">港交所披露易</a> 核对原文，当前尚未自动归档港股公告。</p>}
    {archive ? <ResearchSection title={archive === "saved" ? "我的收藏" : "原始快讯"} empty="">
      <label className="flex items-center gap-2 border-b border-border px-4 py-2">
        <Search className="h-4 w-4 text-muted-foreground" />
        <input className="w-full bg-transparent py-1 text-sm" aria-label="搜索资讯" placeholder="搜索标题、来源或代码"
          value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      {archive === "flash" && <NewsState data={flash.data} error={flash.error} loading={flash.loading} />}
      {archiveItems.length ? archiveItems.map(entry) : <p className="p-4 text-sm text-muted-foreground">
        {archive === "flash" && flash.loading ? "正在获取资讯…" : "当前没有符合条件的条目。"}
      </p>}
    </ResearchSection> : section === "paper" ? <NewspaperDesk /> : section === "calendar" ? <EventsCalendar /> : section === "briefs" ? <>
      <NewsState data={briefs.data} loading={briefs.loading} error={briefs.error ?? ""} />
      <ResearchSection title="今日重点" empty="今天暂无置顶资讯。" loading={briefs.loading} error={briefs.error || undefined}>
        {pinned.length > 0 && pinned.map(entry)}
      </ResearchSection>
      <ResearchSection title="关键资讯" empty="今天暂无其他关键资讯。" loading={briefs.loading} error={briefs.error || undefined}>
        {additional.length > 0 && additional.map(entry)}
      </ResearchSection>
    </> : section === "announcements" ? <ResearchSection title="自选公告" empty="请在行情页添加 A 股自选以查看公告。"
        error={watch.error || announcements.error}>
        {selected && <>
          <label className="flex items-center gap-2 border-b border-border px-4 py-2 text-xs text-muted-foreground">
            自选标的
            <select className="rounded border border-border bg-background p-1.5 text-foreground"
              value={selected.symbol} onChange={event => setSymbol(event.target.value)}>
              {stocks.map(item => <option key={item.symbol} value={item.symbol}>{item.name} · {item.symbol}</option>)}
            </select>
          </label>
          <NewsState data={announcements.data} loading={announcements.loading} error="" />
          {company.length ? company.map(entry) : !announcements.error && <p className="p-4 text-sm text-muted-foreground">
            {announcements.loading ? "正在获取公告…" : announcements.data ? "当前查询窗口未返回公告，不代表该公司没有公告。" : "正在等待公告来源返回。"}
          </p>}
        </>}
      </ResearchSection> : <NewsAiSearch />}
  </div>;
}
