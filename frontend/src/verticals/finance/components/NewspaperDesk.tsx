import { useEffect, useState } from "react";
import { newsJson } from "@/components/NewsHub";
import { Link, useSearchParams } from "react-router-dom";
import { backend } from "@/lib/backend";
import { CODEX_MODEL_CHOICES } from "@/lib/ai-models";
import { newspaperIssues, type Edition, type NewspaperIssue } from "@/data/newspaper";

const editions: { id: Edition; name: string; schedule: string }[] = [
  { id: "hourly", name: "时报", schedule: "每日 06:00、12:00、18:00、24:00，每期覆盖前 6 小时" },
  { id: "daily", name: "日报", schedule: "每日 09:00" },
  { id: "weekly", name: "周报", schedule: "每周日 22:00" },
];


export function NewspaperDesk() {
  const [params, setParams] = useSearchParams();
  const [published, setPublished] = useState<NewspaperIssue[]>([]);
  const [publicationStatus, setPublicationStatus] = useState("正在查询后台出刊状态");
  const [currentModel, setCurrentModel] = useState("正在读取");
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => {
      void newsJson<{ issues: NewspaperIssue[]; status: { state: string } }>("/api/newspaper", controller.signal)
        .then(data => { if (!controller.signal.aborted) { setPublished(data.issues); setPublicationStatus(data.status.state); } })
        .catch(() => { if (!controller.signal.aborted) setPublicationStatus("暂时无法读取后台刊物"); });
    };
    refresh();
    const timer = setInterval(refresh, 60_000);
    void Promise.all([backend.newspaperModel(controller.signal), backend.product()])
      .then(([newspaper, product]) => {
        if (controller.signal.aborted) return;
        const selection = newspaper.selection;
        const provider = selection?.provider ?? product.provider.profile;
        let model = selection?.model?.trim();
        if (provider === "cli-codex" && !model) {
          model = selection ? CODEX_MODEL_CHOICES[0].id : "gpt-6.1-sol";
        }
        if (!model && provider) {
          const optionModel = newspaper.options.find(option => option.id === provider)?.model;
          const configuredModel = product.defaults.model;
          model = typeof configuredModel === "string" && configuredModel.trim()
            ? configuredModel.trim() : optionModel ?? undefined;
        }
        const knownModel = CODEX_MODEL_CHOICES.find(option => option.id === model)?.name;
        setCurrentModel(model ? knownModel ?? model : "未配置");
      })
      .catch(() => { if (!controller.signal.aborted) setCurrentModel("暂不可用"); });
    return () => { controller.abort(); clearInterval(timer); };
  }, []);
  const issues = [...new Map([...published, ...newspaperIssues].map(item => [item.id, item])).values()]
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  const edition = editions.find(item => item.id === params.get("edition")) ?? editions[0]!;
  const available = issues.filter(item => item.edition === edition.id);
  const issue = available.find(item => item.id === params.get("issue")) ?? available[0];

  function openEdition(id: Edition, issueId?: string) {
    const next = new URLSearchParams(params);
    next.set("edition", id);
    if (issueId) next.set("issue", issueId);
    else next.delete("issue");
    setParams(next, { preventScrollReset: true });
  }

  return <section className="glass overflow-hidden" aria-label="报纸">
    <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 border-b border-border px-4 py-3">
      <div role="group" aria-label="刊物类型" className="flex gap-2">
        {editions.map(item => <button key={item.id} type="button" aria-pressed={item.id === edition.id}
          className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted/40 aria-pressed:border-primary aria-pressed:text-primary"
          onClick={() => openEdition(item.id)}>{item.name}</button>)}
      </div>
      <span className="ml-auto text-xs text-muted-foreground">{publicationStatus} · 北京时间</span>
      <span className="text-xs text-muted-foreground">出刊模型：{currentModel}</span>
      <Link className="text-xs text-primary hover:underline" to="/settings/ai?type=newspaper">配置出刊 AI</Link>
      {issue && <label className="flex items-center gap-2 text-xs text-muted-foreground">
        往期
        <select className="rounded border border-border bg-background px-2 py-1.5 text-foreground"
          value={issue.id} onChange={event => openEdition(edition.id, event.target.value)}>
          {available.map((item, index) => <option key={item.id} value={item.id}>
            {item.label}{index === 0 ? " · 最新" : ""}
          </option>)}
        </select>
      </label>}
    </div>
    {issue ? <article className="max-w-[88rem] space-y-6 px-4 py-5" aria-labelledby="issue-heading">
      <header>
        <h3 id="issue-heading" className="text-lg font-semibold">{issue.label}</h3>
        <p className="mt-1 text-xs text-muted-foreground">覆盖时段 {issue.window}</p>
        {issue.coverage && <p className="mt-1 text-xs text-muted-foreground">{issue.coverage}</p>}
      </header>
      <section aria-label="置顶快讯" className="rounded-md border border-border bg-muted/15 px-4 py-3">
        <h4 className="mb-2 text-sm font-semibold">置顶快讯</h4>
        <ul className="space-y-2">
          {issue.stories.slice(0, 3).map(story => <li key={story.eventId} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
            <span className="font-mono text-xs tabular-nums text-primary">{story.time}</span>
            <a className="hover:text-primary" href={"#story-" + story.eventId}>{story.title}</a>
            <a className="text-xs text-muted-foreground hover:text-primary hover:underline" href={story.source.url}
              target="_blank" rel="noopener noreferrer">{story.source.label} ↗</a>
          </li>)}
        </ul>
      </section>
      <section aria-label="事件追踪" className="space-y-4">
        <h4 className="text-sm font-semibold">事件追踪</h4>
        {issue.stories.map((story, index) => {
          const related = issues.filter(item => item.id !== issue.id && item.stories.some(other => other.eventId === story.eventId));
          return <section id={"story-" + story.eventId} key={story.eventId} className="scroll-mt-4 space-y-2 border-t border-border pt-4">
            <h5 className="flex items-baseline gap-2 text-sm font-semibold">
              <span className="shrink-0 text-primary">事件{new Intl.NumberFormat("zh-CN-u-nu-hanidec").format(index + 1)}</span>
              <span aria-hidden="true" className="text-muted-foreground">｜</span>
              <span>{story.title}</span>
            </h5>
            <p className="text-sm leading-6">{story.facts}</p>
            {story.market && <div className="rounded-md border border-border bg-muted/20 px-3 py-2">
              <p className="text-sm leading-6"><span className="font-medium">市场反应 · </span>{story.market.text}</p>
              {story.market.source && <a className="text-xs text-primary hover:underline" href={story.market.source.url}
                target="_blank" rel="noopener noreferrer">{story.market.source.label} ↗</a>}
            </div>}
            <p className="text-sm leading-6 text-muted-foreground"><span className="font-medium text-foreground">解读与跟踪 · </span>{story.reading}</p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
              <a className="text-primary hover:underline" href={story.source.url} target="_blank" rel="noopener noreferrer">{story.source.label} ↗</a>
              {story.backgroundSources?.map(source => <a key={source.url} className="text-primary hover:underline"
                href={source.url} target="_blank" rel="noopener noreferrer">{source.label} ↗</a>)}
              {related.map(item => <button key={item.id} type="button" className="text-muted-foreground hover:text-primary"
                onClick={() => {
                  openEdition(item.edition, item.id);
                  requestAnimationFrame(() => document.getElementById("story-" + story.eventId)?.scrollIntoView({ block: "start" }));
                }}>{Date.parse(item.publishedAt) > Date.parse(issue.publishedAt) ? "后续" : "前情"} · {item.label}</button>)}
            </div>
          </section>;
        })}
      </section>
      <section aria-label="本期总结" className="border-t border-border pt-4">
        <h4 className="mb-2 text-sm font-semibold">本期总结</h4>
        <p className="text-sm leading-6">{issue.summary}</p>
      </section>
      {(issue.upcoming || issue.followup) && <section aria-label="接下来关注" className="border-t border-border pt-4">
        <h4 className="mb-2 text-sm font-semibold">接下来关注</h4>
        <ul className="space-y-2 text-sm">
          {issue.upcoming?.map(event => <li key={event.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="font-mono text-xs text-primary">{Number(event.day.slice(5, 7))}月{Number(event.day.slice(8))}日 {event.time}</span>
            <span>{event.title}</span>
            <a className="text-xs text-primary hover:underline" href={event.url}
              target="_blank" rel="noopener noreferrer">{event.source} ↗</a>
          </li>)}
        </ul>
        {issue.followup && <p className="text-sm leading-6">{issue.followup}</p>}
      </section>}
    </article> : <div className="px-4 py-7 text-sm">
      <p>暂无{edition.name}。</p>
      <p className="mt-2 text-xs text-muted-foreground">计划出刊时间 · {edition.schedule}（北京时间）</p>
    </div>}
  </section>;
}
