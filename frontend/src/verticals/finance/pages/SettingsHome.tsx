import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import { Archive, Bot, Radio, LifeBuoy, Copyright, Github, Globe, Mail } from "lucide-react";
import ReactMarkdown from "react-markdown";
import userGuide from "../../../../../docs/PUBLIC_USER_GUIDE.md?raw";
import { AiPageProvider } from "../../../core/ai/pageContext";
import { Settings, NewspaperModelCard } from "./Settings";
import { ApplicationBackupSettings } from "@/components/ApplicationBackupSettings";
import { MarketSourceInfo } from "@/components/MarketSourceInfo";
import { SecContactCard } from "@/components/SecContactCard";
import { UpdateSettingsCard } from "@/components/UpdateSettingsCard";
import originalLicense from "../../../../../LICENSE?raw";
import publicLicense from "../../../../../LICENSE-PUBLIC.md?raw";
import blackboardLicense from "../../../../../LICENSE-BBLIFE.txt?raw";
import notices from "../../../../../THIRD_PARTY_NOTICES.md?raw";
import "./publicSettings.css";

const sections=[
 {id:"data",name:"数据与备份",detail:"完整导出与导入，保留已保存的数据与页面偏好。",icon:Archive},
 {id:"ai",name:"AI 设置",detail:"选择投研模型、管理连接，出刊AI单独配置。",icon:Bot},
 {id:"sources",name:"行情与资讯",detail:"查看来源、主备、延迟和增强功能说明。",icon:Radio},
 {id:"help",name:"帮助",detail:"BBTrading 公开版使用文档。",icon:LifeBuoy},
 {id:"about",name:"关于",detail:"应用版本、软件许可与联系我们。",icon:Copyright},
] as const;

export function PublicSettingsPage(){
 const {pathname}=useLocation();const [params]=useSearchParams();
 const selected=pathname==="/settings/ai"&&params.get("type")==="sources"?"sources":pathname.split("/")[2];
 const current=sections.find(section=>section.id===selected);
 if(!current)return <Navigate replace to="/settings/data"/>;
 return <div className="public-preferences pb-6"><header className="public-preferences-heading"><p className="public-preferences-eyebrow">PREFERENCES</p><h1>设置</h1><p className="public-preferences-description">按你的习惯，安排属于自己的投研工作台。</p></header>
  <div className="public-preferences-shell"><nav aria-label="设置分类" className="public-preferences-nav">
   <span className="public-preferences-nav-label">应用设置</span>
   {sections.map(({id,name,icon:Icon})=><Link key={id} to={"/settings/"+id} aria-current={selected===id?"page":undefined}><Icon aria-hidden="true" className="h-4 w-4 shrink-0"/>{name}</Link>)}
  </nav><div className="public-preferences-content"><section className="public-preferences-section" aria-labelledby="settings-section-title"><header className="public-preferences-title"><h2 id="settings-section-title">{current.name}</h2><p>{current.detail}</p></header><div className="public-preferences-body">
   {selected==="data"?<ApplicationBackupSettings/>
    :selected==="ai"?<section aria-label="AI 设置"><h2 className="mb-4 text-lg font-semibold">AI 设置</h2><div className="mb-4 flex flex-wrap items-start gap-2"><Link className="rounded border border-border px-3 py-2 text-sm" aria-current={params.get("type")!=="newspaper"?"page":undefined} to="/settings/ai?type=investment"><span className="block">投研 AI</span><span className="mt-1 block text-xs text-muted-foreground">用于投研对话与资讯搜索。</span></Link><Link className="rounded border border-border px-3 py-2 text-sm" aria-current={params.get("type")==="newspaper"?"page":undefined} to="/settings/ai?type=newspaper"><span className="block">出刊 AI</span><span className="mt-1 block text-xs text-muted-foreground">用于报纸内容生成。</span></Link></div><AiPageProvider>{params.get("type")==="newspaper"?<><p className="mb-4 rounded border border-border p-3 text-sm text-muted-foreground">用于手动出刊及已启用的自动计划。保存后可到报纸页生成；保存模型不会自行启用计划。连接检测和出刊可能消耗模型额度。</p><NewspaperModelCard/></>:<Settings investment/>}</AiPageProvider><details className="mt-5 rounded-lg border border-border p-4"><summary className="cursor-pointer text-sm">SEC 官方资料访问（选填）</summary><div className="mt-3"><SecContactCard/></div></details></section>
    :selected==="sources"?<div className="space-y-4"><MarketSourceInfo/></div>
    :selected==="help"?<article aria-label="使用文档" className="public-help-document"><ReactMarkdown>{userGuide}</ReactMarkdown></article>
    :<section aria-label="关于" className="space-y-6"><UpdateSettingsCard/><div className="public-about-section"><h3 className="font-semibold">软件许可</h3><p className="mt-3 text-sm text-muted-foreground">BBTrading公开版投研工作台。自有原创内容与复用内容限制商用，原MIT及第三方授权分别保留，具体范围以对应许可为准。</p></div>{[["公开版自有内容许可",publicLicense],["BBLife复用内容许可",blackboardLicense],["原MIT许可",originalLicense],["第三方与复用声明",notices]].map(([name,text])=><details key={name} className="public-about-section"><summary className="cursor-pointer font-medium">{name}</summary><pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap break-words text-xs leading-6 text-muted-foreground">{text}</pre></details>)}<ContactInfo/></section>}
  </div></section></div></div>
 </div>;
}
function ContactInfo(){return <div className="public-about-section text-sm"><h3 className="font-semibold">联系我们</h3><div className="mt-3 flex flex-wrap items-center gap-3"><a href="mailto:bbchaos@yeah.net" className="inline-flex items-center gap-2 text-primary"><Mail aria-hidden="true" className="h-4 w-4"/>bbchaos@yeah.net</a><a href="https://www.bbchaos.com" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded border border-border px-3 py-2"><Globe aria-hidden="true" className="h-4 w-4"/>网站</a><a href="https://github.com/BBCjesus" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded border border-border px-3 py-2"><Github aria-hidden="true" className="h-4 w-4"/>GitHub</a></div><p className="mt-3 text-muted-foreground">反馈请附版本、操作步骤和错误提示。截图前遮盖AI密钥、登录凭据与私人业务数据。点击邮箱只打开邮件应用，不会自动发送数据。</p></div>;}
