import { useEffect, useRef, useState } from "react";
import { useBlocker } from "react-router-dom";

type BrowserSnapshot={format:string;indexedDB:{decisions:unknown[]};[key:string]:unknown};
type BackupBridge={capture():Promise<BrowserSnapshot>;validate(value:unknown):void;restore(value:BrowserSnapshot):Promise<void>;pause(value:boolean):void};
type BackupWindow=Window&{bbTradingBackup?:BackupBridge};
type Summary={mode:"full"|"browser";cards:number;files:number;accountsIncluded?:boolean;preservesAccounts?:boolean};
type Status={lastExport:{createdAt:string;files:number;cards:number}|null;locked:boolean;activeId?:string|null;undoId?:string|null;locations?:{business:string}};
type Pending={id:string;previous:BrowserSnapshot};
const button="rounded border border-border px-3 py-2 text-sm disabled:opacity-50";
const clock=(value:string)=>new Date(value).toLocaleString("zh-CN",{hour12:false});
async function request<T>(action:string,body?:unknown):Promise<T>{
 const response=await fetch("/api/application-backup/"+action,{method:body===undefined?"GET":"POST",headers:body===undefined?undefined:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});
 const value=await response.json();if(!response.ok)throw new Error(value.error||"备份服务请求失败。");return value;
}
function bridge():BackupBridge{const api=(window as BackupWindow).bbTradingBackup;if(!api)throw new Error("备份组件尚未就绪，请稍后重试或刷新页面。");return api;}
function download(value:unknown,name:string){const url=URL.createObjectURL(new Blob([JSON.stringify(value)],{type:"application/json"}));const anchor=document.createElement("a");anchor.href=url;anchor.download=name;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

export function ApplicationBackupSettings(){
 const [status,setStatus]=useState<Status|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const [candidate,setCandidate]=useState<{snapshot:unknown;browser:BrowserSnapshot;summary:Summary;undoId?:string}|null>(null);
 const [pending,setPending]=useState<Pending|null>(null);
 const blocker=useBlocker(busy||!!pending);
 const file=useRef<HTMLInputElement>(null);
 const refresh=()=>request<Status>("status").then(setStatus);
 useEffect(()=>{void refresh().catch(()=>setMessage("备份状态暂不可用，请确认本机服务运行。"));},[]);
 useEffect(()=>{if(!busy&&!pending)return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);},[busy,pending]);
 useEffect(()=>{if(!busy&&!pending&&blocker.state==="blocked")blocker.reset();},[busy,pending,blocker]);
 async function exportBackup(){
  setBusy(true);setMessage("");
  try{const snapshot=await request<unknown>("export",{browser:await bridge().capture()});download(snapshot,"BBTrading-完整备份-"+new Date().toISOString().slice(0,10)+".json");await refresh();setMessage("完整备份已生成，请确认浏览器已将文件保存到你选择的位置。");}
  catch(error){setMessage(error instanceof Error?error.message:"完整备份失败，未生成文件。");}finally{setBusy(false);}
 }
 async function choose(selected:File){
  setBusy(true);setMessage("");
  try{
   if(selected.size>128*1024*1024)throw new Error("备份文件超过128 MiB。");
   const snapshot=JSON.parse(await selected.text());
   const summary=await request<Summary>("inspect",{snapshot});
   const raw=snapshot.snapshot??snapshot;
   const browser=(summary.mode==="full"?raw.browser:raw) as BrowserSnapshot;bridge().validate(browser);
   setCandidate({snapshot,browser,summary});
  }catch(error){setMessage(error instanceof Error?error.message:"备份文件格式无效，未修改数据。");}finally{setBusy(false);}
 }
 async function finishUnknown(operation:Pending){
  setBusy(true);
  try{
   const result=await request<{state:string}>("restore-status?id="+encodeURIComponent(operation.id));
   if(result.state==="completed"){setMessage("恢复已完成，正在重新载入。");location.reload();return;}
   if(result.state==="applying")throw new Error("本机恢复结果尚未确认，请停止修改数据并保留当前页面。");
   await bridge().restore(operation.previous);
   await request("rollback",{id:operation.id});bridge().pause(false);setPending(null);setMessage("恢复未完成，已回退到恢复前数据。");await refresh();
  }catch(error){setMessage((error instanceof Error?error.message:"无法确认恢复结果。")+" 请保留当前页面并重试确认。");}finally{setBusy(false);}
 }
 async function undoLastImport(){
  if(!status?.undoId)return;
  setBusy(true);setMessage("");
  try{
   const snapshot=await request<{browser:BrowserSnapshot}>("recovery?id="+encodeURIComponent(status.undoId));
   const original=await request<{mode:"full"|"browser"}>("restore-status?id="+encodeURIComponent(status.undoId));
   const target=original.mode==="browser"?snapshot.browser:snapshot;
   const summary=await request<Summary>("inspect",{snapshot:target});bridge().validate(snapshot.browser);
   setCandidate({snapshot:target,browser:snapshot.browser,summary,undoId:status.undoId});
  }catch(error){setMessage(error instanceof Error?error.message:"暂时无法撤销上次导入，请重试。");}finally{setBusy(false);}
 }
 async function restore(){
  if(!candidate)return;
  setBusy(true);setMessage("");let prepared:Pending|null=null;
  try{
   bridge().pause(true);
   const previous=await bridge().capture();
   const result=await request<{id:string}>(candidate.undoId?"undo-prepare":"prepare",candidate.undoId?{id:candidate.undoId,current:previous}:{snapshot:candidate.snapshot,current:previous});
   prepared={id:result.id,previous};setPending(prepared);
   void refresh().catch(()=>{});
   await bridge().restore(candidate.browser);
   try{await request("commit",{id:result.id});}
   catch{
    // A lost response must not be mistaken for a failed commit.
    let state:string;
    try{state=(await request<{state:string}>("restore-status?id="+encodeURIComponent(result.id))).state;}
    catch{setMessage("无法确认本机恢复结果，暂不覆盖回退数据。请点击“重试确认恢复结果”。");setCandidate(null);return;}
    if(state==="applying"){setMessage("本机恢复未结束，请停止修改并重试确认。");setCandidate(null);return;}
    if(state!=="completed")throw new Error("本机数据恢复未完成。");
   }
   setCandidate(null);setMessage("恢复完成，正在重新载入。");location.reload();
  }catch(error){
   try{if(prepared){await bridge().restore(prepared.previous);await request("rollback",{id:prepared.id});}bridge().pause(false);setPending(null);setMessage((error instanceof Error?error.message:"恢复失败。")+" 未完成恢复，原数据已保留或回退。");}
   catch{setMessage("自动回退未完成，请停止修改并保留页面，重试确认恢复结果。");}
   setCandidate(null);void refresh().catch(()=>{});
  }finally{setBusy(false);}
 }
 async function recoverActive(id:string){
  if(!confirm("将取消此次未完成的导入，恢复导入前的数据状态。请先关闭其他标签页。继续？"))return;
  setBusy(true);
  try{
   const api=bridge();api.pause(true);
   const protectedValue=await request<{browser:BrowserSnapshot}>("recovery?id="+encodeURIComponent(id));
   const previous=await api.capture();
   await request("rollback",{id});
   try{await api.restore(protectedValue.browser);}catch(error){await api.restore(previous);throw error;}
   setMessage("已回到导入前的数据状态，正在重新载入。");location.reload();
  }catch(error){setMessage((error instanceof Error?error.message:"回退未完成。")+" 请保留当前页面并停止修改数据。");}finally{setBusy(false);}
 }
 return <section className="space-y-5" aria-label="数据与备份">
  <div><h2 className="text-lg font-semibold">数据与备份</h2><p className="mt-2 text-sm text-muted-foreground">将当前浏览器与本机实例的业务数据合并为一个备份文件。备份不会上传到外部服务器。</p></div>
  <div className="rounded-lg border border-border p-4 text-sm"><h3 className="font-semibold">数据保存位置</h3>
   <div className="mt-4"><h4 className="font-medium">本机数据目录</h4><p className="mt-2 text-muted-foreground">内容：个人账户（含月度盈亏）、自选与分组、交易流水、资料库文件、投研报告、已保存的报纸、日历与公告。</p><p className="mt-2 text-muted-foreground">保存位置：</p><p className="mt-1 break-all rounded bg-muted/30 p-3 font-mono text-xs">{status?.locations?.business??"目录暂未读取，请确认本机服务运行。"}</p></div>
   <div className="mt-5"><h4 className="font-medium">浏览器存储</h4><p className="mt-2 text-muted-foreground">内容：决策卡、笔记、图片、对话、事件视界、日历关注、感悟纪律、资讯收藏和支持的页面偏好（含账户列宽）。</p><p className="mt-2 text-muted-foreground">保存位置：当前浏览器中属于 <span className="break-all font-mono text-xs">{location.origin}</span> 的站点存储，由浏览器管理，不在上面的本机数据目录中。</p></div>
   <div className="mt-5 text-muted-foreground"><h4 className="font-medium text-foreground">提示</h4><ul className="mt-2 list-disc space-y-2 pl-5"><li>换端口、换浏览器或切换浏览器用户后，不会自动显示原来的决策卡等浏览器记录，本机数据目录不受换浏览器影响</li><li>换电脑后，这两处数据都不会自动迁移。请先在原电脑导出，再在新电脑的程序中导入。</li><li>仅复制本机数据目录不是完整备份。建议使用下方“导出数据”，一起保存当前浏览器与本机实例的业务数据。</li></ul></div>
  </div>
  <div className="rounded-lg border border-border p-4 text-sm"><h3 className="font-semibold">备份范围</h3>
   <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground"><li>本机数据目录</li><li>浏览器存储</li><li>不包含AI密钥、模型配置、自动出刊计划、登录凭据、程序环境、日志、网络缓存和运行中间文件。</li></ul>
   <p className="mt-3 text-xs text-muted-foreground">仅包含当前浏览器和当前实例；关闭其他标签页再恢复。单个本机文件最多32 MiB，本机文件合计64 MiB，完整JSON最多128 MiB；超限会停止，不会截断导出。恢复操作期间不要关闭程序。</p>
  </div>
  <p className="text-sm text-muted-foreground">最近生成完整备份：{status?.lastExport?clock(status.lastExport.createdAt):"尚无记录"}</p>
  <div className="rounded-lg border border-border p-4 text-sm"><h3 className="font-semibold">导出数据</h3><p className="my-3 text-muted-foreground">将浏览器与本机业务数据导出为一个完整 JSON 文件，方便备份或换电脑。</p><button className={button} disabled={busy||!!pending||status?.locked} onClick={()=>void exportBackup()}>{busy?"处理中…":"导出数据"}</button><details className="mt-3"><summary className="cursor-pointer text-primary">查看导出步骤与文件位置</summary><ol className="mt-3 list-decimal space-y-2 pl-5 text-muted-foreground"><li>在保存决策卡的浏览器中打开本页，点击“导出数据”。</li><li>将 BBTrading-完整备份-日期.json 保存到你选择的目录；未询问位置时，通常保存在浏览器设置的下载目录，可按 Ctrl+J 查看。</li><li>确认文件已下载，再复制到自己的备份介质。程序不会自动上传备份。</li></ol></details></div>
  <div className="rounded-lg border border-border p-4 text-sm"><h3 className="font-semibold">导入数据</h3><p className="my-3 text-muted-foreground">选择完整备份或旧浏览器备份，校验并确认后恢复数据；完整导入会替换业务数据，不是合并。</p><button className={button} disabled={busy||!!pending||status?.locked} onClick={()=>file.current?.click()}>导入数据</button><details className="mt-3"><summary className="cursor-pointer text-primary">查看导入步骤与工具说明</summary><ol className="mt-3 list-decimal space-y-2 pl-5 text-muted-foreground"><li>先导出当前数据，关闭本系统其他标签页，保持程序运行。</li><li>点击“导入数据”选择 JSON 文件；核对文件范围、决策卡和本机文件数量，再确认恢复。</li><li>导入成功后自动重新载入，可使用“撤销上次导入”回到导入前。AI配置与密钥保持原样，需要换电脑时自行重新配置。</li><li>遇到中断，按页面提示确认结果或回退未完成的恢复，不要手动覆盖目录。</li></ol><p className="mt-3 text-muted-foreground">本页就是完整导入导出工具，无需运行命令。浏览器数据必须由当前浏览器读取，单独运行本机文件复制脚本无法完成完整备份。</p></details>
   <input ref={file} type="file" accept=".json,application/json" className="hidden" onChange={event=>{const selected=event.currentTarget.files?.[0];event.currentTarget.value="";if(selected)void choose(selected);}}/>
  </div>
  <p className="text-xs text-muted-foreground">兼容旧浏览器备份。旧文件只恢复浏览器业务数据，本机业务文件和AI配置保持原样。</p>
  {message&&<p role="status" className="rounded border border-border p-3 text-sm">{message}</p>}
  {blocker.state==="blocked"&&<p role="alert" className="text-sm text-warning">备份或恢复尚未结束，请完成当前操作后再切换页面。</p>}
  {pending&&<button className={button} disabled={busy} onClick={()=>void finishUnknown(pending)}>重试确认恢复结果</button>}
  {status?.locked&&!pending&&<p role="alert" className="text-sm text-warning">有尚未结束的导入任务，请勿继续修改数据。请使用下方按钮回退此次未完成的恢复。</p>}
  {status?.locked&&status.activeId&&!pending&&<button className={button} disabled={busy} onClick={()=>void recoverActive(status.activeId!)}>回退此次未完成的恢复</button>}
  <div className="rounded-lg border border-border p-4 text-sm"><h3 className="font-semibold">撤销上次导入</h3><p className="my-3 text-muted-foreground">恢复到上次导入前的数据状态。导入后新增或修改的内容不会合并保留，撤销前请先导出当前数据。</p><button className={button} disabled={busy||!!pending||status?.locked||!status?.undoId} onClick={()=>void undoLastImport()}>撤销上次导入</button>{!status?.undoId&&<p className="mt-2 text-xs text-muted-foreground">暂无可撤销的导入记录。</p>}</div>
  {candidate&&<RestoreConfirm undo={!!candidate.undoId} summary={candidate.summary} busy={busy} close={()=>setCandidate(null)} confirm={()=>void restore()}/>}
 </section>;
}
function RestoreConfirm({summary,busy,close,confirm,undo}:{undo:boolean;summary:Summary;busy:boolean;close:()=>void;confirm:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);useEffect(()=>{dialog.current?.showModal();},[]);
 return <dialog ref={dialog} aria-labelledby="restore-confirm-title" onCancel={event=>{event.preventDefault();if(!busy)close();}} className="w-[min(520px,95vw)] rounded-xl border border-border bg-card p-5 text-foreground shadow-xl backdrop:bg-black/60">
  <h3 id="restore-confirm-title" className="font-semibold">{undo?"确认撤销上次导入？":`确认恢复${summary.mode==="full"?"完整应用备份":"旧浏览器备份"}？`}</h3>
  <p className="mt-3 text-sm">将替换当前浏览器业务数据，导入 {summary.cards} 张决策卡。{summary.mode==="full"?`本机业务文件也将替换为备份中的 ${summary.files} 个文件，不是合并。`:"本机业务文件保持原样。"}</p>
  {summary.mode==="full"&&<p className="mt-3 text-sm text-muted-foreground">{summary.preservesAccounts?"此备份未声明 bb 账户范围，现有个人账户将保留。":summary.accountsIncluded?"包含个人账户，账户数据将随完整备份一起替换。":"此 bb 备份不含账户文件，完整恢复会清除现有账户文件。"}</p>}
  <p className="mt-3 text-sm text-muted-foreground">请先关闭其他标签页。AI密钥和登录信息不会恢复或清除。{undo?"撤销会替换导入后的新增或修改内容，建议先导出当前数据。":"导入后可通过“撤销上次导入”返回导入前的状态。"}</p>
  <div className="mt-5 flex justify-end gap-2"><button autoFocus className={button} disabled={busy} onClick={close}>取消</button><button className={button+" text-danger"} disabled={busy} onClick={confirm}>{busy?"正在恢复，请勿关闭…":undo?"确认撤销":"确认恢复"}</button></div>
 </dialog>;
}
