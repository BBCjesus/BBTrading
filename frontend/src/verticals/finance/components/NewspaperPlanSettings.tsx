import { useEffect, useRef, useState } from "react";
import { backend, type NewspaperPlanInfo } from "@/lib/backend";

export function NewspaperPlanSettings({ onChange, disabled }: { onChange: (info: NewspaperPlanInfo) => void; disabled: boolean }) {
  const [info,setInfo]=useState<NewspaperPlanInfo|null>(null),[draft,setDraft]=useState({enabled:false,hours:6,anchor:"06:00"});
  const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const callback=useRef(onChange);callback.current=onChange;
  useEffect(()=>{
    let active=true,initialized=false;
    const load=()=>void backend.newspaperPlan().then(value=>{if(!active)return;setInfo(value);callback.current(value);if(!initialized){setDraft(value.plan);initialized=true;}}).catch(()=>{if(active)setMessage("出刊计划暂时无法读取，请稍后重试。");});
    load();const timer=setInterval(load,60000);return()=>{active=false;clearInterval(timer);};
  },[]);
  async function save(){setBusy(true);setMessage("");try{const value=await backend.saveNewspaperPlan(draft);setInfo(value);setDraft(value.plan);callback.current(value);setMessage(value.plan.enabled?"计划已保存，将从下一个出刊时点开始；不会立即批量补刊。":"计划已保存，自动出刊已关闭。");}catch(error){setMessage(error instanceof Error?error.message:"计划保存失败。");}finally{setBusy(false);}}
  return <details className="border-b border-border px-4 py-3 text-sm"><summary className="cursor-pointer font-medium">出刊周期与自动计划 · {info?.plan.enabled?"已开启":"未开启"}</summary>
    <div className="mt-4 space-y-3"><div className="flex flex-wrap items-center gap-4"><label className="space-x-2">出刊周期<select aria-label="出刊周期" className="rounded border border-border bg-background p-2" disabled={!info||busy||disabled} value={draft.hours} onChange={event=>setDraft({...draft,hours:Number(event.target.value)})}>{[1,2,4,6,12,24].map(hours=><option key={hours} value={hours}>{hours}小时</option>)}</select></label>
      <label className="space-x-2">起点（北京时间）<input aria-label="出刊起点" type="time" className="rounded border border-border bg-background p-2" disabled={!info||busy||disabled} value={draft.anchor} onChange={event=>setDraft({...draft,anchor:event.target.value})}/></label></div>
      <p className="text-xs text-muted-foreground">1—12小时生成时报，24小时生成日报；周报独立手动生成。每期覆盖此前一个完整周期，手动生成也使用此周期设置。</p>
      <label className="flex items-center gap-2"><input type="checkbox" aria-label="启用自动出刊" checked={draft.enabled} disabled={!info||busy||disabled} onChange={event=>setDraft({...draft,enabled:event.target.checked})}/>启用自动出刊</label>
      <p className="text-xs text-muted-foreground">开启后使用已保存的出刊AI，最多每天{24/draft.hours}次，可能消耗模型额度。仅程序运行且电脑未休眠时可准时出刊；恢复后最多处理最近一期，不批量补刊，失败期次不自动重试。</p>
      {info&&<p className="text-xs text-muted-foreground">当前已保存：每{info.plan.hours}小时，起点{info.plan.anchor}；{info.plan.enabled?"下次自动出刊":"下一个周期结束"}：{info.nextTime}（北京时间）。</p>}
      <button type="button" disabled={!info||busy||disabled} onClick={()=>void save()} className="rounded border border-border px-3 py-2 text-sm disabled:opacity-50">{busy?"正在保存…":"保存出刊计划"}</button>
      {message&&<p role="status" className="text-xs text-muted-foreground">{message}</p>}
    </div></details>;
}
