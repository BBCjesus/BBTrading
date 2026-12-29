import { useEffect, useState } from "react";
import { newsJson } from "@/components/NewsHub";
import { Link, useSearchParams } from "react-router-dom";
import { backend, type NewspaperGeneration, type NewspaperPlanInfo, type FixedNewspaperPlan } from "@/lib/backend";
import { NewspaperRangeDialog } from "@/components/NewspaperRangeDialog";
import { CODEX_MODEL_CHOICES } from "@/lib/ai-models";
import { type Edition, type NewspaperIssue } from "@/data/newspaper";

const editions: { id: Edition; name: string }[] = [
  { id: "hourly", name: "时报" },
  { id: "daily", name: "日报" },
  { id: "weekly", name: "周报" },
];
const autoNoticeKey = "bb-newspaper-auto-notice:v1";
const dismissedFailureKey = "bb-newspaper-dismissed-failure:v1";

export function NewspaperDesk() {
  const [params, setParams] = useSearchParams();
  const [published, setPublished] = useState<NewspaperIssue[]>([]);
  const [currentModel, setCurrentModel] = useState("正在读取");
  const [configured, setConfigured] = useState(false);
  const [manual, setManual] = useState<NewspaperGeneration | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [generationError, setGenerationError] = useState("");
  const [dismissedFailure, setDismissedFailure] = useState(() => {
    try { return sessionStorage.getItem(dismissedFailureKey) ?? ""; } catch { return ""; }
  });
  const [plan,setPlan]=useState<NewspaperPlanInfo|null>(null);
  const [choosingRange,setChoosingRange]=useState(false),[savingCycle,setSavingCycle]=useState(false);
  const running = manual?.state === "collecting" || manual?.state === "generating";
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => {
      void newsJson<{ issues: NewspaperIssue[]; status: { state: string }; manual: NewspaperGeneration | null }>("/api/newspaper", controller.signal)
        .then(data => { if (!controller.signal.aborted) { setPublished(data.issues); setManual(data.manual); } })
        .catch(() => { if (!controller.signal.aborted) setGenerationError("暂时无法读取后台刊物，请稍后刷新。"); });
    };
    refresh();
    const timer = setInterval(refresh, running ? 2000 : 60_000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [running]);
  useEffect(() => {
    const controller = new AbortController();
    void backend.newspaperModel(controller.signal)
      .then(newspaper => {
        if (controller.signal.aborted) return;
        const selection = newspaper.selection;
        const provider = selection?.provider;
        setConfigured(Boolean(selection));
        let model = selection?.model?.trim();
        if (provider === "cli-codex" && !model) {
          model = CODEX_MODEL_CHOICES[0].id;
        }
        if (!model && provider) {
          const optionModel = newspaper.options.find(option => option.id === provider)?.model;
          model = optionModel ?? undefined;
        }
        const knownModel = CODEX_MODEL_CHOICES.find(option => option.id === model)?.name;
        setCurrentModel(model ? knownModel ?? model : selection ? (newspaper.options.find(item=>item.id===provider)?.label??provider)+" · 默认模型" : "未配置");
      })
      .catch(() => { if (!controller.signal.aborted) setCurrentModel("暂不可用"); });
    return () => controller.abort();
  }, []);
  useEffect(()=>{
    let active=true;
    const refresh=()=>void backend.newspaperPlan().then(value=>{if(active)setPlan(value);}).catch(()=>{if(active)setGenerationError("出刊周期暂时无法读取，请稍后刷新。");});
    refresh();const timer=setInterval(refresh,60000);
    return()=>{active=false;clearInterval(timer);};
  },[]);
  const issues = [...published]
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  const edition = editions.find(item => item.id === params.get("edition")) ?? editions[0]!;
  const available = issues.filter(item => item.edition === edition.id);
  const issue = available.find(item => item.id === params.get("issue")) ?? available[0];
  const fixed = edition.id === 'hourly' ? null : plan?.[edition.id];
  const schedule = edition.id === 'hourly' ? plan : fixed;
  const currentTask = manual?.edition === edition.id ? manual : null;
  const visibleTask = currentTask?.state === 'failed' && currentTask.id === dismissedFailure ? null : currentTask;
  const currentRunning = running && Boolean(currentTask);

  function openEdition(id: Edition, issueId?: string) {
    setGenerationError("");
    const next = new URLSearchParams(params);
    next.set("edition", id);
    if (issueId) next.set("issue", issueId);
    else next.delete("issue");
    setParams(next, { preventScrollReset: true });
  }

  async function generate(range: {start:string;end:string}) {
    if (submitting || running || !configured) return;
    setSubmitting(true); setGenerationError("");
    try {
      if(Date.parse(range.start)>=Date.parse(range.end))throw new Error("结束时间须晚于开始时间。");
      const result = await backend.generateNewspaper(edition.id,range);
      setManual(result.task);
      setChoosingRange(false);
      if (result.existing && result.task.issueId) openEdition(result.task.edition, result.task.issueId);
    } catch (error) { setGenerationError(error instanceof Error ? error.message : "出刊请求未完成，请重试。"); }
    finally { setSubmitting(false); }
  }

  async function changeCycle(hours:number){
    if(!plan||running||submitting||savingCycle)return;
    setSavingCycle(true);setGenerationError("");
    try{setPlan(await backend.saveNewspaperPlan({...plan.plan,hours}));if(edition.id!=='weekly')openEdition(hours===24?'daily':'hourly');}
    catch(error){setGenerationError(error instanceof Error?error.message:"周期保存失败，请重试。");}
    finally{setSavingCycle(false);}
  }

  async function toggleAutomatic(enabled:boolean){
    if(!plan||running||submitting||savingCycle||!configured)return;
    if(enabled){
      let acknowledged=false;
      try{acknowledged=localStorage.getItem(autoNoticeKey)==='true';}catch{/* Ask again when browser storage is unavailable. */}
      if(!acknowledged&&!window.confirm(`开启后将每${plan.plan.hours}小时调用出刊AI，持续消耗模型额度。首次自动出刊：${plan.nextTime}（北京时间）。程序关闭或电脑休眠期间无法出刊，不立即补刊。是否开启？`))return;
    }
    setSavingCycle(true);setGenerationError("");
    try{
      setPlan(await backend.saveNewspaperPlan({...plan.plan,enabled}));
      if(enabled){try{localStorage.setItem(autoNoticeKey,'true');}catch{/* Confirmation remains required next time. */}}
    }catch(error){setGenerationError(error instanceof Error?error.message:"自动出刊设置保存失败，请重试。");}
    finally{setSavingCycle(false);}
  }

  async function changeFixedPlan(kind:'daily'|'weekly',change:Partial<FixedNewspaperPlan>){
    if(!plan||running||submitting||savingCycle||!configured)return;
    const next={...plan[kind].plan,...change};
    if(change.enabled===true&&!window.confirm(`开启后将${kind==='daily'?'每天':'每周'}调用出刊AI，消耗模型额度。首次自动出刊：${plan[kind].nextTime}（北京时间）。与时报及手动生成独立；已有出刊任务时顺延执行，不立即补刊。是否开启？`))return;
    setSavingCycle(true);setGenerationError('');
    try{setPlan(await backend.saveFixedNewspaperPlan(kind,next));}
    catch(error){setGenerationError(error instanceof Error?error.message:'计划保存失败，请重试。');}
    finally{setSavingCycle(false);}
  }

  return <section className="glass overflow-hidden" aria-label="报纸">
    <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 border-b border-border px-4 py-3">
      <div role="group" aria-label="刊物类型" className="flex gap-2">
        {editions.map(item => <button key={item.id} type="button" aria-pressed={item.id === edition.id}
          className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted/40 aria-pressed:border-primary aria-pressed:text-primary"
          onClick={() => openEdition(item.id)}>{item.name}</button>)}
      </div>
      <span className="ml-auto text-xs text-muted-foreground">出刊模型：{currentModel}</span>
      <Link className="text-xs text-primary hover:underline" to="/settings/ai?type=newspaper">配置出刊 AI</Link>
      {edition.id==='hourly'&&<>
        <label className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" role="switch" aria-label="自动出刊" checked={plan?.plan.enabled??false} disabled={!plan||!configured||running||submitting||savingCycle} onChange={event=>void toggleAutomatic(event.target.checked)} className="accent-primary"/>自动出刊</label>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">出刊周期<select aria-label="出刊周期" className="rounded border border-border bg-background px-2 py-1.5" disabled={!plan||running||submitting||savingCycle} value={plan?.plan.hours??6} onChange={event=>void changeCycle(Number(event.target.value))}>{[1,2,4,6,12,...(plan?.plan.hours===24?[24]:[])].map(hours=><option key={hours} value={hours}>{hours}小时{hours===24?'（旧日报计划）':''}</option>)}</select></label>
      </>}
      {edition.id!=='hourly'&&<>
        <label className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" role="switch" aria-label={`${edition.name}自动出刊`} checked={fixed?.plan.enabled??false} disabled={!fixed||!configured||running||submitting||savingCycle} onChange={event=>void changeFixedPlan(edition.id as 'daily'|'weekly',{enabled:event.target.checked})} className="accent-primary"/>{edition.name}自动出刊</label>
        {edition.id==='weekly'&&<label className="flex items-center gap-2 text-xs text-muted-foreground">每周<select aria-label="周报出刊星期" className="rounded border border-border bg-background px-2 py-1.5" disabled={!fixed||running||submitting||savingCycle} value={fixed?.plan.weekday??0} onChange={event=>void changeFixedPlan('weekly',{weekday:Number(event.target.value)})}>{['周日','周一','周二','周三','周四','周五','周六'].map((day,index)=><option key={day} value={index}>{day}</option>)}</select></label>}
        <label className="flex items-center gap-2 text-xs text-muted-foreground">北京时间<select aria-label={`${edition.name}出刊时间`} className="rounded border border-border bg-background px-2 py-1.5" disabled={!fixed||running||submitting||savingCycle} value={fixed?.plan.time??(edition.id==='daily'?'09:00':'22:00')} onChange={event=>void changeFixedPlan(edition.id as 'daily'|'weekly',{time:event.target.value})}>{Array.from({length:24},(_,hour)=>`${String(hour).padStart(2,'0')}:00`).map(time=><option key={time} value={time}>{time}</option>)}</select></label>
      </>}
      <button type="button" disabled={!configured || !plan || submitting || currentRunning || savingCycle} onClick={() => {
        if(running){setGenerationError(`${editions.find(item=>item.id===manual?.edition)?.name??'其他刊物'}正在出刊，请等待完成后再提交本刊范围；自动计划保持不变。`);return;}
        setGenerationError("");setChoosingRange(true);
      }} className="rounded border border-primary px-3 py-1.5 text-sm text-primary disabled:opacity-50">{submitting ? "正在提交…" : currentRunning ? "正在出刊…" : "手动选择范围"}</button>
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
    <p className="px-4 pt-2 text-xs text-muted-foreground">三种刊物自动计划与手动范围独立；任务依次执行，同类型同范围不重复出刊。{schedule&&` ${schedule.plan.enabled?'下次自动出刊：'+schedule.nextTime:'本刊自动出刊未开启'}（北京时间）。`}</p>
    {(!configured||visibleTask||(generationError&&!choosingRange))&&<div className="space-y-2 px-4 py-2 text-xs text-muted-foreground">
      {!configured && <p>请先配置并保存出刊 AI，不会自动使用投研 AI。</p>}
      {visibleTask && <p role={visibleTask.state === "failed" ? "alert" : "status"} className={visibleTask.state === "failed" ? "rounded border border-destructive/40 bg-destructive/5 p-2 text-destructive" : ""}>
        {visibleTask.state === 'failed' && <span className="mb-1 block">上次出刊失败 · 尝试开始于 {new Date(visibleTask.startedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})}（北京时间）</span>}
        {edition.name}：{visibleTask.message}{visibleTask.errorCode && <span className="ml-2">（错误类别：{visibleTask.errorCode}）</span>}
        {visibleTask.errorCode === 'agent_quota' && <span className="mt-1 block">这是上次调用结果，不代表当前额度状态。额度恢复后可手动重试，或等待下次自动出刊。</span>}
        {visibleTask.state === 'failed' && <button type="button" className="ml-3 underline" onClick={() => {
          setDismissedFailure(visibleTask.id);
          try { sessionStorage.setItem(dismissedFailureKey,visibleTask.id); } catch { /* Dismissal still works in memory. */ }
        }}>关闭此提示</button>}
      </p>}
      {generationError && !choosingRange && <p role="alert">{generationError}</p>}
      {currentTask?.state === "completed" && currentTask.issueId && <button type="button" className="text-primary" onClick={() => openEdition(currentTask.edition, currentTask.issueId)}>查看本期</button>}
    </div>}
    {choosingRange&&<NewspaperRangeDialog edition={edition.id} hours={plan?.plan.hours??6} busy={submitting} error={generationError} close={()=>setChoosingRange(false)} generate={generate}/>}
    {issue ? <article className="max-w-[88rem] space-y-6 px-4 py-5" aria-labelledby="issue-heading">
      <header>
        <h3 id="issue-heading" className="text-lg font-semibold">{issue.label}</h3>
        <p className="mt-1 text-xs text-muted-foreground">覆盖时段 {issue.window}</p>
        {issue.generatedAt&&<p className="mt-1 text-xs text-muted-foreground">实际生成时间：{new Date(issue.generatedAt).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false})}（北京时间） · 使用模型：{issue.writer?.provider} / {issue.writer?.model}</p>}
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
      <p className="mt-2 text-xs text-muted-foreground">配置出刊 AI 后，可点击“手动选择范围”选择时间并生成。</p>
    </div>}
  </section>;
}
