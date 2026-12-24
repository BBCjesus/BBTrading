import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import { Archive, Bot, Radio, LifeBuoy, Copyright } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { AiPageProvider } from "../../../core/ai/pageContext";
import { AiSettingsPage } from "./Settings";
import { ApplicationBackupSettings } from "@/components/ApplicationBackupSettings";
import { UpdateSettingsCard } from "@/components/UpdateSettingsCard";
import { About } from "./About";
import userGuide from "../../../../../docs/USER_GUIDE.md?raw";
import originalLicense from "../../../../../LICENSE?raw";
import blackboardLicense from "../../../../../LICENSE-BBLIFE.txt?raw";
import notices from "../../../../../THIRD_PARTY_NOTICES.md?raw";
import "./publicSettings.css";

const sections = [
 {id:"data",name:"数据与备份",detail:"导出当前浏览器和本机实例的业务数据，校验后导入或撤销。",icon:Archive},
 {id:"ai",name:"AI 设置",detail:"投研与出刊分别配置，保留你明确保存的模型。",icon:Bot},
 {id:"sources",name:"行情与资讯",detail:"查看数据来源、更新口径及当前接收状态。",icon:Radio},
 {id:"help",name:"帮助",detail:"BBTrading 自用完整版使用说明。",icon:LifeBuoy},
 {id:"about",name:"关于",detail:"应用版本与软件许可。",icon:Copyright},
] as const;
export function SettingsHome() {
 const {pathname}=useLocation();const [params]=useSearchParams();
 const selected=pathname==="/settings/ai"&&params.get("type")==="sources"?"sources":pathname.split("/")[2];
 const current=sections.find(section=>section.id===selected);
 if(!current)return <Navigate replace to="/settings/data"/>;
 return <div className="public-preferences pb-6"><header className="public-preferences-heading"><p className="public-preferences-eyebrow">PREFERENCES</p><h1>设置</h1><p className="public-preferences-description">按你的习惯，安排属于自己的投研工作台。</p></header>
  <div className="public-preferences-shell"><nav aria-label="设置分类" className="public-preferences-nav"><span className="public-preferences-nav-label">应用设置</span>
   {sections.map(({id,name,icon:Icon})=><Link key={id} to={"/settings/"+id} aria-current={selected===id?"page":undefined}><Icon aria-hidden="true" className="h-4 w-4 shrink-0"/>{name}</Link>)}
  </nav><div className="public-preferences-content"><section className="public-preferences-section" aria-labelledby="settings-section-title"><header className="public-preferences-title"><h2 id="settings-section-title">{current.name}</h2><p>{current.detail}</p></header><div className="public-preferences-body">
   {selected==="data"?<ApplicationBackupSettings/>
    :selected==="ai"?<AiPageProvider><AiSettingsPage embedded/></AiPageProvider>
    :selected==="sources"?<section aria-label="行情与资讯来源说明" className="space-y-5 text-sm leading-7"><h3 className="text-lg font-semibold">行情</h3><p>全球市场、我的自选和决策卡沿用 bb 完整行情能力，包括沪深300、美股和币安合约。点击行情查看实际来源和报价时间；不同市场、周期和数据源覆盖不同，刷新不代表逐笔实时。</p><h3 className="text-lg font-semibold">资讯与报纸</h3><p>普通资讯按页面请求取数，可手动刷新，不调用AI；报纸和归档有独立通道。报纸自动计划默认关闭，由你明确启用；手动出刊按选定范围整理已取得的材料，来源失败或资料不足不代表没有消息。</p><h3 className="text-lg font-semibold">核对来源</h3><p>按页面展示的来源链接、报价时间和覆盖说明核对原文。此页不修改行情来源、调度或出刊模型。</p></section>
    :selected==="help"?<article aria-label="使用文档" className="public-help-document"><ReactMarkdown>{userGuide}</ReactMarkdown></article>
    :<section aria-label="关于" className="space-y-6"><UpdateSettingsCard/><About/>{[["原MIT许可",originalLicense],["BBLife复用内容许可",blackboardLicense],["第三方与复用声明",notices]].map(([name,text])=><details key={name} className="public-about-section"><summary className="cursor-pointer font-medium">{name}</summary><pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap break-words text-xs leading-6 text-muted-foreground">{text}</pre></details>)}</section>}
  </div></section></div></div></div>;
}
