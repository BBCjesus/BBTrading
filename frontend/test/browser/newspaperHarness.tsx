import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { NewspaperDesk } from "../../src/verticals/finance/components/NewspaperDesk";
import "../../src/index.css";
const state = { posts: 0, generations: 0, failNext: false, plan: JSON.parse(sessionStorage.getItem("synthetic-paper-plan") ?? '{"enabled":false,"hours":6,"anchor":"06:00"}'), task: JSON.parse(sessionStorage.getItem('synthetic-active-task')??'null') as any, range: null as any };
const fixed={daily:JSON.parse(sessionStorage.getItem('synthetic-daily-plan')??'{"enabled":false,"time":"09:00"}'),weekly:JSON.parse(sessionStorage.getItem('synthetic-weekly-plan')??'{"enabled":false,"time":"22:00","weekday":0}')};
(state as any).fixed=fixed;
(window as any).paperTest = state;
window.fetch = async (input, options) => {
 const url=new URL(String(input),location.href),body=options?.body?JSON.parse(String(options.body)):null;
 if(url.pathname==='/api/newspaper/model') return Response.json({selection:{provider:'cli-codex',model:'gpt-6.1-sol'},options:[],locked:false});
 if(url.pathname.startsWith('/api/newspaper/plan')) {
  if(body){if(url.pathname.endsWith('/daily')){fixed.daily=body;sessionStorage.setItem('synthetic-daily-plan',JSON.stringify(body));}else if(url.pathname.endsWith('/weekly')){fixed.weekly=body;sessionStorage.setItem('synthetic-weekly-plan',JSON.stringify(body));}else{state.plan=body;sessionStorage.setItem('synthetic-paper-plan',JSON.stringify(body));}}
  return Response.json({plan:state.plan,perDay:24/state.plan.hours,nextTime:'2026-12-23 18:00',lastAttempt:null,previews:{},daily:{plan:fixed.daily,nextTime:'2026-12-24 '+fixed.daily.time,lastAttempt:null},weekly:{plan:fixed.weekly,nextTime:'2026-12-27 '+fixed.weekly.time,lastAttempt:null}});
 }
 if(url.pathname==='/api/newspaper')return Response.json({issues:[],manual:state.task,status:{state:'手动出刊'}});
 if(url.pathname==='/api/newspaper/generate') {
  if(state.failNext){state.failNext=false;state.posts++;state.task={id:'synthetic-failure',edition:body.edition,state:'failed',startedAt:Date.now(),errorCode:'agent_timeout',message:'出刊模型等待超时，未保存新刊。'};return Response.json({started:true,existing:false,task:state.task});}
  state.posts++;const existing=JSON.stringify(body)===JSON.stringify(state.range);state.range=body;if(!existing)state.generations++;
  state.task={id:'synthetic-task',edition:body.edition,issueId:'synthetic-issue',state:'completed',startedAt:Date.now(),message:'虚构验证：已完成，未调用模型'};
  return Response.json({started:!existing,existing,task:state.task});
 }
 throw Error('Unexpected test request: '+url.pathname);
};
createRoot(document.getElementById('root')!).render(<BrowserRouter><p>隔离验证 · 使用虚构配置，所有按钮均不调用真实模型</p><NewspaperDesk/></BrowserRouter>);
