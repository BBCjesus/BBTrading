// Uses an isolated browser, API and synthetic data only. No production or trial data.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { createApiServer } from "../../../backend/src/api.ts";
const here=path.dirname(fileURLToPath(import.meta.url)),repo=path.resolve(here,"../../..");
const artifacts=path.join(repo,".local/settings-backup-verification");await fs.mkdir(artifacts,{recursive:true});
const work=await fs.mkdtemp(path.join(artifacts,"case-")),dataRoot=path.join(work,"data"),downloads=path.join(work,"downloads");
await fs.mkdir(dataRoot,{recursive:true});await fs.mkdir(downloads,{recursive:true});
process.env.BBTRADING_BROWSER_BACKUP_ROOT=path.join(work,"browser-protection");
process.env.BBTRADING_USER_CONFIG=path.join(work,"absent-config.json");
process.env.BBTRADING_SCHEDULER="off";
const board=name=>({revision:1,groups:[{id:"g",name}],items:[{symbol:"600519",name:"虚构标的",kind:"stock",groups:["g"]}]});
await fs.writeFile(path.join(dataRoot,"watch-board.json"),JSON.stringify(board("原分组")));
await fs.writeFile(path.join(dataRoot,"config.json"),JSON.stringify({apiKey:"SYNTHETIC-PRIVATE-CONFIG"}));
const token="synthetic-local-backup-test-token-only";
const api=createApiServer({repoRoot:repo,dataRoot,python:"unused",node:process.execPath},{token});
await new Promise(resolve=>api.listen(0,"127.0.0.1",resolve));
const apiBase="http://127.0.0.1:"+api.address().port;
const outDir=path.join(work,"dist");
await build({configFile:false,root:here,plugins:[react()],logLevel:"error",resolve:{alias:{"@":path.join(repo,"frontend/src/verticals/finance")}},build:{outDir,emptyOutDir:false,rollupOptions:{input:path.join(here,"settings.html")}}});
let dropCommit=false,failModels=false,modelGenerations=0;
let paperPosts=0,paperGenerations=0,paperTask=null,paperIssues=[];
let paperPlan={enabled:false,hours:6,anchor:'06:00'},paperRange=null,paperSelection={provider:'cli-codex',model:'gpt-synthetic'};
const fixedPaperPlans={daily:{enabled:false,time:'09:00'},weekly:{enabled:false,time:'22:00',weekday:0}};
const paperPlanInfo=()=>({plan:paperPlan,perDay:24/paperPlan.hours,nextTime:'2026-12-23 18:00',lastAttempt:null,daily:{plan:fixedPaperPlans.daily,nextTime:'2026-12-24 09:00',lastAttempt:null},weekly:{plan:fixedPaperPlans.weekly,nextTime:'2026-12-27 22:00',lastAttempt:null},previews:Object.fromEntries(['hourly','daily','weekly'].map(edition=>[edition,{edition,startTime:'2026-12-23 06:00',endTime:'2026-12-23 12:00'}]))});
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,"http://localhost");
  if(process.argv.includes('--paper-only')){
   const reply=value=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));};
   if(url.pathname==='/api/newspaper/model'){if(req.method==='POST'){const chunks=[];for await(const chunk of req)chunks.push(chunk);paperSelection=JSON.parse(Buffer.concat(chunks).toString());}reply({selection:paperSelection,options:[{id:'cli-codex',label:'Synthetic Codex',model:null,envKey:null},{id:'cli-claude',label:'Claude Code',model:null,envKey:null},{id:'cli-codebuddy',label:'WorkBuddy / CodeBuddy',model:null,envKey:null}],locked:false});return;}
   if(url.pathname==='/api/local-agents/codex/models'){reply({models:[{id:'gpt-synthetic',name:'Synthetic',isDefault:true}],queriedAt:new Date().toISOString()});return;}
   if(['/api/newspaper/plan','/api/newspaper/plan/daily','/api/newspaper/plan/weekly'].includes(url.pathname)){if(req.method==='POST'){const chunks=[];for await(const chunk of req)chunks.push(chunk);const next=JSON.parse(Buffer.concat(chunks).toString());if(url.pathname.endsWith('/daily'))fixedPaperPlans.daily=next;else if(url.pathname.endsWith('/weekly'))fixedPaperPlans.weekly=next;else paperPlan=next;}reply(paperPlanInfo());return;}
   if(url.pathname==='/api/newspaper'){reply({issues:paperIssues,manual:paperTask,status:{state:paperTask?.message??'手动出刊 · 定时出刊未开启',lastChecked:0},schedulerEnabled:false});return;}
   if(url.pathname==='/api/newspaper/generate'){
    const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=JSON.parse(Buffer.concat(chunks).toString()),{edition}=body;const previous=paperRange;paperRange=body;paperPosts++;
    if(paperTask?.state==='completed'&&JSON.stringify(previous)===JSON.stringify(body)){reply({started:false,existing:true,task:paperTask});return;}
    paperGenerations++;paperTask={id:'synthetic-task',edition,state:'generating',startedAt:Date.now(),message:'正在编写虚构刊物'};
    res.statusCode=202;reply({started:true,existing:false,task:paperTask});return;
   }
   if(url.pathname==='/test/paper-complete'){
    paperTask={...paperTask,state:'completed',issueId:'synthetic-issue',message:'本期已生成并保存。'};
    paperIssues=[{id:'synthetic-issue',edition:paperTask.edition,publishedAt:'2026-12-23T12:00:00+08:00',label:'虚构验证刊物',window:'虚构时段',summary:'虚构总结',stories:[{eventId:'s',title:'虚构新闻标题',time:'11:00',facts:'虚构事实',reading:'虚构解读',source:{label:'虚构来源',url:'https://example.com/synthetic'}}]}];reply({ok:true});return;
   }
   if(url.pathname==='/test/paper-fail'){
    paperTask={...paperTask,state:'failed',errorCode:'agent_timeout',message:'出刊模型等待超时，请稍后手动重试。未保存新刊，已有刊物保留。'};reply({ok:true});return;
   }
   if(url.pathname.startsWith('/api/newspaper')||url.pathname==='/api/chat'||url.pathname==='/api/llm-probe'){throw Error('Unexpected paper API request');}
  }
  if(process.argv.includes('--models-only')){
   if(url.pathname==='/api/local-agents'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify([{provider:'cli-codex',name:'Codex',available:true,authenticated:true,installed:true,status:'ready',version:'synthetic',detail:'Synthetic only'}]));return;}
   if(url.pathname==='/api/local-agents/codex/models'){res.writeHead(failModels?400:200,{'Content-Type':'application/json'});res.end(JSON.stringify(failModels?{error:'codex_models_unavailable',message:'虚构模型查询失败'}:{models:[{id:'gpt-future',name:'Future model',isDefault:true},{id:'gpt-other',name:'Other model',isDefault:false}],queriedAt:new Date().toISOString()}));return;}
   if(url.pathname==='/api/llm/probe'){modelGenerations++;res.writeHead(500).end();return;}
  }
  if(url.pathname.startsWith("/api/")){
   const chunks=[];for await(const chunk of req)chunks.push(chunk);
   const response=await fetch(apiBase+url.pathname.slice(4)+url.search,{method:req.method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:req.method==="GET"?undefined:Buffer.concat(chunks)});
   const body=Buffer.from(await response.arrayBuffer());
   if(dropCommit&&url.pathname.endsWith("/commit")){dropCommit=false;res.destroy();return;}
   res.writeHead(response.status,{"Content-Type":"application/json"});res.end(body);return;
  }
  const requested=url.pathname==="/browser-backup.js"?path.join(repo,"frontend/public/browser-backup.js"):url.pathname.startsWith("/assets/")?path.join(outDir,url.pathname):path.join(outDir,"settings.html");
  if(requested!==path.join(repo,"frontend/public/browser-backup.js")&&!requested.startsWith(outDir+path.sep)){res.writeHead(403).end();return;}
  res.setHeader("Content-Type",requested.endsWith(".js")?"application/javascript":requested.endsWith(".css")?"text/css":"text/html");res.end(await fs.readFile(requested));
 }catch{res.writeHead(500).end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const profile=path.join(work,"browser-profile");
const child=spawn("C:/Program Files/Google/Chrome/Application/chrome.exe",["--headless=new","--disable-gpu","--no-first-run","--no-default-browser-check","--disable-extensions","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{windowsHide:true,stdio:"ignore"});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));let socket;
try{
 let port;for(let n=0;n<100;n++){try{port=Number((await fs.readFile(path.join(profile,"DevToolsActivePort"),"utf8")).split("\n")[0]);break;}catch{await delay(100);}}
 assert.ok(port);
 const target=await(await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:"PUT"})).json();socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
 const pending=new Map(),errors=[];let nextId=0;
 socket.onmessage=message=>{const value=JSON.parse(message.data);if(value.method==="Runtime.exceptionThrown")errors.push(value.params.exceptionDetails.text);if(value.id){const item=pending.get(value.id);pending.delete(value.id);value.error?item.reject(value.error):item.resolve(value.result);}};
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++nextId;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{const value=await send("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(value.exceptionDetails)throw new Error(value.exceptionDetails.exception?.description||value.exceptionDetails.text);return value.result.value;};
 const wait=async expression=>{for(let n=0;n<150;n++){if(await evaluate(expression))return;await delay(100);}throw new Error("Timed out: "+expression);};
 const click=text=>evaluate(`[...document.querySelectorAll('button')].find(button=>button.textContent===${JSON.stringify(text)}).click()`);
 const capture=()=>evaluate("window.bbTradingBackup.capture()");
 const seed=title=>evaluate(`(async()=>{const value=await window.bbTradingBackup.capture();value.indexedDB={present:true,decisions:[{id:'synthetic',title:${JSON.stringify(title)},createdAt:1,notes:{decision:'虚构笔记'},images:{}}]};value.localStorage={'bb-news-saved-v1':'[]','bb-market-enhancement:v1':'false'};await window.bbTradingBackup.restore(value);localStorage.setItem('investment-llm','SYNTHETIC-PRIVATE-AI');})()`);
 const upload=async filename=>{const doc=await send("DOM.getDocument");const result=await send("DOM.querySelector",{nodeId:doc.root.nodeId,selector:"input[type=file]"});await send("DOM.setFileInputFiles",{nodeId:result.nodeId,files:[filename]});await wait("Boolean(document.querySelector('dialog[open]'))");};
 await send("Page.enable");await send("Runtime.enable");await send("Page.setDownloadBehavior",{behavior:"allow",downloadPath:downloads});
 await send("Page.navigate",{url:"http://127.0.0.1:"+server.address().port+"/settings"});await send("Page.bringToFront");
 await wait("Boolean(window.bbTradingBackup&&document.querySelector('input[type=file]'))");
 assert.equal(await evaluate("location.pathname"),"/settings/data");
 assert.equal(await evaluate("document.querySelectorAll('[aria-label=设置分类] a').length"),5);
 assert.equal(await evaluate("document.body.textContent.includes('设置总览')"),false);
 assert.equal(await evaluate("document.body.textContent.includes('保护副本')"),false);
 await wait("document.body.textContent.includes('"+dataRoot.replaceAll("\\","\\\\")+"')");
 assert.deepEqual(await evaluate("[...document.querySelectorAll('[aria-label=设置分类] a')].map(a=>a.textContent)"),["数据与备份","AI 设置","行情与资讯","帮助","关于"]);
 if(process.argv.includes('--paper-only')){
  await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/news'});await send('Page.bringToFront');
  await wait("[...document.querySelectorAll('button')].some(button=>button.textContent==='手动选择范围'&&!button.disabled)");
  assert.equal(paperPosts,0);assert.equal(await evaluate("document.body.textContent.includes('暂无时报。')"),true);
  assert.equal(await evaluate("document.body.textContent.includes('霍尔木兹')"),false);
  assert.equal(await evaluate("document.querySelectorAll('input[type=date],input[type=time],input[type=datetime-local]').length"),0);
  assert.equal(await evaluate("document.body.textContent.includes('出刊周期与自动计划')"),false);
  for(const edition of ['日报','周报']){
   await click(edition);
   assert.equal(await evaluate("document.querySelectorAll('[aria-label=自动出刊],[aria-label=出刊周期]').length"),0);
   assert.equal(await evaluate(`document.querySelector('[aria-label=${edition}自动出刊]').checked`),false);
   assert.equal(await evaluate(`document.querySelector('[aria-label=${edition}出刊时间]').options.length`),24);
   assert.equal(await evaluate("[...document.querySelectorAll('button')].some(button=>button.textContent==='手动选择范围'&&!button.disabled)"),true);
  }
  await click('时报');
  assert.equal(await evaluate("document.querySelector('[aria-label=出刊周期]').options.length"),5);
  assert.equal(await evaluate("document.querySelector('[aria-label=出刊周期]').value"),'6');
  assert.equal(await evaluate("document.querySelector('[aria-label=自动出刊]').checked"),false);
  await evaluate("window.autoPrompts=[];window.confirm=message=>{window.autoPrompts.push(message);return false;};document.querySelector('[aria-label=自动出刊]').click()");
  assert.equal(paperPlan.enabled,false);assert.equal(await evaluate("document.querySelector('[aria-label=自动出刊]').checked"),false);
  assert.equal(await evaluate("window.autoPrompts[0].includes('模型额度')"),true);
  assert.equal(await evaluate("window.autoPrompts[0].includes('首次自动出刊：2026-12-23 18:00（北京时间）')"),true);
  await evaluate("window.confirm=message=>{window.autoPrompts.push(message);return true;};document.querySelector('[aria-label=自动出刊]').click()");
  await wait("document.querySelector('[aria-label=自动出刊]').checked&&!document.querySelector('[aria-label=自动出刊]').disabled");
  assert.equal(paperPlan.enabled,true);assert.equal(paperPosts,0);assert.equal(paperPlan.hours,6);
  assert.equal(await evaluate("document.body.textContent.includes('下次 2026-12-23 18:00')"),false);
  assert.equal(await evaluate("document.body.textContent.includes('手动出刊 · 自动出刊未开启')"),false);
  await send('Page.reload');await wait("Boolean(document.querySelector('[aria-label=自动出刊]')?.checked)&&!document.querySelector('[aria-label=自动出刊]').disabled");
  await evaluate("document.querySelector('[aria-label=自动出刊]').click()");await wait("!document.querySelector('[aria-label=自动出刊]').checked&&!document.querySelector('[aria-label=自动出刊]').disabled");
  assert.equal(paperPlan.enabled,false);
  await evaluate("window.confirm=()=>{throw Error('Unexpected repeated auto confirmation');};document.querySelector('[aria-label=自动出刊]').click()");
  await wait("document.querySelector('[aria-label=自动出刊]').checked&&!document.querySelector('[aria-label=自动出刊]').disabled");
  await evaluate("document.querySelector('[aria-label=自动出刊]').click()");await wait("!document.querySelector('[aria-label=自动出刊]').checked&&!document.querySelector('[aria-label=自动出刊]').disabled");
  await evaluate("(()=>{const input=document.querySelector('[aria-label=出刊周期]');input.value='1';input.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await wait("document.querySelector('[aria-label=出刊周期]').value==='1'&&!document.querySelector('[aria-label=出刊周期]').disabled");
  assert.equal(paperPlan.hours,1);assert.equal(paperPlan.enabled,false);assert.equal(paperPlan.anchor,'06:00');assert.equal(paperPosts,0);
  await click('手动选择范围');await wait("Boolean(document.querySelector('dialog[open]'))");
  assert.equal(await evaluate("document.querySelectorAll('dialog input[type=date]').length"),2);
  assert.equal(await evaluate("document.querySelectorAll('input[type=time],input[type=datetime-local]').length"),0);
  assert.equal(await evaluate("document.querySelector('[aria-label=出刊开始小时]').options.length"),24);
  await click('取消');assert.equal(paperPosts,0);
  const fillRange=async()=>{
   await click('手动选择范围');await wait("Boolean(document.querySelector('dialog[open]'))");
   await evaluate("(()=>{for(const label of ['出刊开始日期','出刊结束日期']){const input=document.querySelector('[aria-label='+label+']');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'2026-12-23');input.dispatchEvent(new Event('input',{bubbles:true}));}for(const [label,value]of [['出刊开始小时','08'],['出刊结束小时','10']]){const input=document.querySelector('[aria-label='+label+']');input.value=value;input.dispatchEvent(new Event('change',{bubbles:true}));}})()");
  };
  await fillRange();await click('确认生成');await wait("document.body.textContent.includes('正在编写虚构刊物')");
  assert.equal(paperPosts,1);assert.equal(paperGenerations,1);
  assert.equal(paperRange.start,'2026-12-23T00:00:00.000Z');assert.equal(paperRange.end,'2026-12-23T02:00:00.000Z');
  assert.equal(await evaluate("Boolean(document.querySelector('dialog[open]'))"),false);
  assert.equal(await evaluate("[...document.querySelectorAll('button')].find(button=>button.textContent==='正在出刊…').disabled"),true);
  await send('Page.reload');await delay(300);await send('Page.bringToFront');await wait("document.body.textContent.includes('正在编写虚构刊物')");
  assert.equal(paperPosts,1);
  await evaluate("fetch('/test/paper-complete').then(response=>response.json())");await wait("document.body.textContent.includes('虚构新闻标题')");
  assert.equal(await evaluate("Boolean(document.querySelector('a[href=\"https://example.com/synthetic\"]'))"),true);
  await fillRange();await click('确认生成');await wait("!document.querySelector('dialog[open]')");assert.equal(paperPosts,2);assert.equal(paperGenerations,1);
  await fillRange();await evaluate("(()=>{const input=document.querySelector('[aria-label=出刊结束小时]');input.value='11';input.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await click('确认生成');await wait("document.body.textContent.includes('正在编写虚构刊物')");
  await evaluate("fetch('/test/paper-fail').then(response=>response.json())");
  await wait("document.querySelector('[role=alert]')?.textContent.includes('错误类别：agent_timeout')");
  assert.equal(await evaluate("document.querySelector('[role=alert]').textContent.includes('未保存新刊')&&document.querySelector('[role=alert]').classList.contains('text-destructive')"),true);
  assert.equal(await evaluate("document.body.textContent.includes('虚构新闻标题')&&Boolean(document.querySelector('a[href=\"https://example.com/synthetic\"]'))"),true);
  await click('日报');await click('时报');await send('Page.reload');
  await wait("document.querySelector('[role=alert]')?.textContent.includes('未保存新刊')");
  assert.equal(paperPosts,3);assert.equal(paperGenerations,2);assert.equal(paperIssues.length,1);assert.equal(paperPlan.enabled,false);
  await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/settings/ai?type=newspaper'});await send('Page.bringToFront');await wait("[...document.querySelectorAll('button')].some(button=>button.textContent==='Claude Code')");
  await click('Claude Code');await click('测试并保存');await wait("document.body.textContent.includes('连接通过，配置已保存')");assert.deepEqual(paperSelection,{provider:'cli-claude'});
  await click('WorkBuddy / CodeBuddy');await click('测试并保存');await wait("document.body.textContent.includes('连接通过，配置已保存')");assert.deepEqual(paperSelection,{provider:'cli-codebuddy'});
  assert.deepEqual(errors,[]);console.log(JSON.stringify({autoDefaultOffSixHours:true,firstEnableConfirmsQuota:true,cancelLeavesAutoOff:true,autoSettingPersists:true,noticeRemembered:true,toggleDoesNotGenerate:true,cycleDoesNotEnableAuto:true,rangeDialogHourOnly:true,cancelDoesNotGenerate:true,reloadKeepsTask:true,existingIssueNoRegeneration:true,failedAlertHasCategoryAndStyle:true,failurePreservesIssue:true,reloadFailureDoesNotRetry:true,syntheticOnly:true}));
 }else if(process.argv.includes('--models-only')){
  await evaluate("localStorage.setItem('bb-investment-llm',JSON.stringify({provider:'cli-codex',model:'gpt-old',baseURL:'',apiKey:''}));document.querySelector('a[href=\"/settings/ai\"]').click()");
  const select="[...document.querySelectorAll('label')].find(label=>label.textContent.includes('Codex 模型'))?.querySelector('select')";
  await wait("Boolean("+select+"?.querySelector('option[value=\"gpt-future\"]'))");
  assert.equal(await evaluate(select+'.value'),'gpt-old');
  await evaluate("(()=>{const input="+select+";Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(input,'gpt-future');input.dispatchEvent(new Event('change',{bubbles:true}));})()");
  failModels=true;await click('刷新模型');await wait("document.body.textContent.includes('虚构模型查询失败')");
  assert.equal(await evaluate(select+'.value'),'gpt-future');
  assert.equal(await evaluate("JSON.parse(localStorage.getItem('bb-investment-llm')).model"),'gpt-old');
  failModels=false;await click('刷新模型');await wait("!document.body.textContent.includes('虚构模型查询失败')");
  assert.equal(await evaluate(select+'.value'),'gpt-future');
  await evaluate("localStorage.removeItem('bb-investment-llm')");await send('Page.reload');await delay(300);await wait(select+"?.value==='gpt-future'");
  assert.equal(modelGenerations,0);assert.deepEqual(errors,[]);
  console.log(JSON.stringify({dynamicModelChoices:true,savedModelPreserved:true,failurePreservesSelection:true,refreshWorks:true,newSetupUsesCatalogDefault:true,noModelGeneration:true}));
 }else if(process.argv.includes('--layout-only')){
  await evaluate("document.querySelector('a[href=\"/settings/help\"]').click()");await wait("Boolean(document.querySelector('[aria-label=使用文档]'))");
  assert.equal(await evaluate("document.body.textContent.includes('数据导入与换电脑')"),true);
  assert.equal(await evaluate("document.body.textContent.includes('mailto:')"),false);
  await evaluate("document.querySelector('a[href=\"/settings/about\"]').click()");await wait("Boolean(document.querySelector('a[href=\"https://github.com/BBCjesus\"] svg'))");
  assert.equal(await evaluate("Boolean(document.querySelector('a[href=\"https://www.bbchaos.com\"] svg')&&document.querySelector('a[href=\"mailto:bbchaos@yeah.net\"]'))"),true);
  await evaluate("document.querySelector('a[href=\"/settings/data\"]').click()");await wait("Boolean(document.querySelector('input[type=file]'))");
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await evaluate("document.documentElement.classList.add('light');document.documentElement.classList.remove('dark')");
  await delay(150);
  const lightBackground=await evaluate("getComputedStyle(document.querySelector('.public-preferences-shell')).backgroundColor");
  let shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(artifacts,'settings-layout-light.png'),Buffer.from(shot.data,'base64'));
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.public-preferences-shell')).display"),'grid');
  await evaluate("document.documentElement.classList.remove('light');document.documentElement.classList.add('dark')");await delay(100);
  assert.notEqual(await evaluate("getComputedStyle(document.querySelector('.public-preferences-shell')).backgroundColor"),lightBackground);
  shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(artifacts,'settings-layout-dark.png'),Buffer.from(shot.data,'base64'));
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await delay(100);
  assert.equal(await evaluate("innerWidth"),390);
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.public-preferences-shell')).gridTemplateColumns.split(' ').length"),1);
  assert.equal(await evaluate("document.documentElement.scrollWidth<=innerWidth"),true);
  shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(artifacts,'settings-layout-mobile.png'),Buffer.from(shot.data,'base64'));
  console.log(JSON.stringify({defaultBackupPage:true,fiveNavigationItems:true,actualDataLocations:true,helpDocument:true,aboutContactAndSvgLinks:true,noOverview:true,lightAndDark:true,mobileNoPageOverflow:true}));
 }else{
 await seed("原卡");
 await click("导出数据");
 let downloaded;for(let n=0;n<100;n++){downloaded=(await fs.readdir(downloads)).find(name=>name.endsWith(".json"));if(downloaded)break;await delay(100);}assert.ok(downloaded);
 const backupFile=path.join(downloads,downloaded),backup=JSON.parse(await fs.readFile(backupFile,"utf8"));
 assert.equal(backup.format,"bbtrading-application-backup");assert.doesNotMatch(JSON.stringify(backup),/SYNTHETIC-PRIVATE/);
 await fs.writeFile(path.join(dataRoot,"watch-board.json"),JSON.stringify(board("后来分组")));await seed("后来卡");
 await upload(backupFile);await click("取消");assert.equal((await capture()).indexedDB.decisions[0].title,"后来卡");assert.equal(JSON.parse(await fs.readFile(path.join(dataRoot,"watch-board.json"),"utf8")).groups[0].name,"后来分组");
 await upload(backupFile);dropCommit=true;await click("确认恢复");
 await wait("Boolean(window.bbTradingBackup&&document.querySelector('input[type=file]')&&!document.querySelector('dialog[open]'))");await delay(300);await send("Page.bringToFront");
 assert.equal((await capture()).indexedDB.decisions[0].title,"原卡");assert.equal(JSON.parse(await fs.readFile(path.join(dataRoot,"watch-board.json"),"utf8")).groups[0].name,"原分组");
 assert.equal(await evaluate("localStorage.getItem('investment-llm')==='SYNTHETIC-PRIVATE-AI'"),true);
 assert.match(await fs.readFile(path.join(dataRoot,"config.json"),"utf8"),/SYNTHETIC-PRIVATE-CONFIG/);
 const protections=(await fs.readdir(path.join(dataRoot,"application-backups"))).filter(name=>name.startsWith("recovery-"));assert.equal(protections.length,1);
 const before=JSON.parse(await fs.readFile(path.join(dataRoot,"application-backups",protections[0]),"utf8"));assert.equal(before.browser.indexedDB.decisions[0].title,"后来卡");
 // Undo must survive reload, confirm replacement, and restore both browser and business.
 await fs.writeFile(path.join(dataRoot,"watch-board.json"),JSON.stringify(board("导入后新增分组")));await seed("导入后新增卡");
 await click("撤销上次导入");await wait("Boolean(document.querySelector('dialog[open]'))");await click("取消");
 assert.equal((await capture()).indexedDB.decisions[0].title,"导入后新增卡");
 await click("撤销上次导入");await wait("Boolean(document.querySelector('dialog[open]'))");await click("确认撤销");
 await wait("Boolean(window.bbTradingBackup&&document.querySelector('input[type=file]')&&!document.querySelector('dialog[open]'))");await delay(300);await send("Page.bringToFront");
 assert.equal((await capture()).indexedDB.decisions[0].title,"后来卡");assert.equal(JSON.parse(await fs.readFile(path.join(dataRoot,"watch-board.json"),"utf8")).groups[0].name,"后来分组");
 await wait("[...document.querySelectorAll('button')].find(button=>button.textContent==='撤销上次导入')?.disabled");
 assert.equal(await evaluate("localStorage.getItem('investment-llm')==='SYNTHETIC-PRIVATE-AI'"),true);
 await upload(backupFile);await click("确认恢复");await delay(400);await wait("Boolean(window.bbTradingBackup&&document.querySelector('input[type=file]')&&!document.querySelector('dialog[open]'))");await send("Page.bringToFront");
 const legacy=structuredClone(backup.browser);delete legacy.preferencesVersion;legacy.localStorage={};legacy.indexedDB.decisions[0].title="旧版卡";
 const legacyFile=path.join(work,"old-browser.json");await fs.writeFile(legacyFile,JSON.stringify({snapshot:legacy}));await upload(legacyFile);await click("确认恢复");await delay(500);await wait("Boolean(window.bbTradingBackup&&document.querySelector('input[type=file]')&&!document.querySelector('dialog[open]'))");await send("Page.bringToFront");
 assert.equal((await capture()).indexedDB.decisions[0].title,"旧版卡");assert.equal(JSON.parse(await fs.readFile(path.join(dataRoot,"watch-board.json"),"utf8")).groups[0].name,"原分组");assert.equal(await evaluate("localStorage.getItem('bb-market-enhancement:v1')"),"false");
 await evaluate("(()=>{const api=window.bbTradingBackup,restore=api.restore;let first=true;api.restore=async value=>{await restore(value);if(first){first=false;throw new Error('synthetic browser restore failure');}};})()");
 await upload(backupFile);await click("确认恢复");await wait("Boolean(document.querySelector('[role=status]')?.textContent.includes('原数据已保留或回退'))");assert.equal((await capture()).indexedDB.decisions[0].title,"旧版卡");
 // Simulate a page closing after preparation, before any commit.
 await evaluate(`(async()=>{const current=await window.bbTradingBackup.capture();const response=await fetch('/api/application-backup/prepare',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({snapshot:${JSON.stringify(backup)},current})});if(!response.ok)throw new Error('prepare failed');})()`);
 await send("Page.reload");await delay(400);await send("Page.bringToFront");await wait("[...document.querySelectorAll('button')].some(button=>button.textContent==='回退此次未完成的恢复')");
 await evaluate("window.confirm=()=>true");await click("回退此次未完成的恢复");await delay(500);await wait("Boolean(window.bbTradingBackup&&document.querySelector('input[type=file]'))");
 assert.equal((await capture()).indexedDB.decisions[0].title,"旧版卡");
 const recovered=await evaluate("fetch('/api/application-backup/status').then(response=>response.json())");assert.equal(recovered.locked,false);
 const screenshot=await send("Page.captureScreenshot",{format:"png"});await fs.writeFile(path.join(artifacts,"settings-data.png"),Buffer.from(screenshot.data,"base64"));
 assert.deepEqual(errors,[]);
 const report={fiveCategories:true,downloadExcludesKeys:true,cancelNoChanges:true,fullRestore:true,undoImportRestoresBrowserAndBusiness:true,undoCancelNoChanges:true,undoDisabledAfterSuccess:true,lostCommitResponseConfirmed:true,oldBackupKeepsBusinessAndNewPreferences:true,browserFailureRollback:true,preRestoreProtection:true,credentialsUnchanged:true,interruptedPrepareRecoverable:true,syntheticDataOnly:true};
 await fs.writeFile(path.join(artifacts,"report.json"),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }
}finally{socket?.close();child.kill();server.closeAllConnections();api.closeAllConnections();await Promise.all([new Promise(resolve=>server.close(resolve)),new Promise(resolve=>api.close(resolve))]);}
