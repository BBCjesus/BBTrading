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
process.chdir(path.join(repo,"frontend"));
const artifacts=path.join(repo,".local/settings-backup-verification");await fs.mkdir(artifacts,{recursive:true});
const work=await fs.mkdtemp(path.join(artifacts,"case-")),dataRoot=path.join(work,"data"),downloads=path.join(work,"downloads");
await fs.mkdir(dataRoot,{recursive:true});await fs.mkdir(downloads,{recursive:true});
process.env.BBTRADING_BROWSER_BACKUP_ROOT=path.join(work,"browser-protection");
process.env.BBTRADING_USER_CONFIG=path.join(work,"absent-config.json");
process.env.BBTRADING_SCHEDULER="off";
const board=name=>({revision:1,groups:[{id:"g",name}],items:[{symbol:"600519",name:"虚构标的",kind:"stock",groups:["g"]}]});
await fs.writeFile(path.join(dataRoot,"watch-board.json"),JSON.stringify(board("原分组")));
await fs.writeFile(path.join(dataRoot,"config.json"),JSON.stringify({apiKey:"SYNTHETIC-PRIVATE-CONFIG"}));
const account=profit=>({version:3,revision:1,accounts:[{id:'binance',opening:null,records:[],monthlyProfits:[{month:'2026-11',profit,note:'虚构账单'}]},{id:'a-shares',opening:null,records:[],monthlyProfits:[]}]});
await fs.writeFile(path.join(dataRoot,'personal-accounts.json'),JSON.stringify(account(12345)));
const token="synthetic-local-backup-test-token-only";
const api=createApiServer({repoRoot:repo,dataRoot,python:"unused",node:process.execPath},{token});
await new Promise(resolve=>api.listen(0,"127.0.0.1",resolve));
const apiBase="http://127.0.0.1:"+api.address().port;
const outDir=path.join(work,"dist");
await build({configFile:false,root:here,plugins:[react()],logLevel:"error",resolve:{alias:{"@":path.join(repo,"frontend/src/verticals/finance")}},build:{outDir,emptyOutDir:false,rollupOptions:{input:path.join(here,"settings.html")}}});
let dropCommit=false;
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,"http://localhost");
  if(url.pathname==='/api/local-agents'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify([]));return;}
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
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++nextId;const timer=setTimeout(()=>{pending.delete(id);reject(new Error('Browser command timed out: '+method));},15000);pending.set(id,{resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);}});socket.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{const value=await send("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(value.exceptionDetails)throw new Error(value.exceptionDetails.exception?.description||value.exceptionDetails.text);return value.result.value;};
 const wait=async expression=>{for(let n=0;n<150;n++){if(await evaluate(expression))return;await delay(100);}throw new Error("Timed out: "+expression);};
 const click=text=>evaluate(`[...document.querySelectorAll('button')].find(button=>button.textContent===${JSON.stringify(text)}).click()`);
 const capture=()=>evaluate("window.bbTradingBackup.capture()");
 const seed=title=>evaluate(`(async()=>{const value=await window.bbTradingBackup.capture();value.indexedDB={present:true,decisions:[{id:'synthetic',title:${JSON.stringify(title)},createdAt:1,notes:{decision:'虚构笔记'},images:{'11111111-1111-4111-8111-111111111111':'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg=='},eventHorizon:{topic:'虚构事件',branches:[]},calendarEvents:[]}]};value.localStorage={'bb-news-saved-v1':'[]','bb-market-enhancement:v1':'false','bb-investment-workspace:reflection-discipline:v1':JSON.stringify({reflection:${JSON.stringify(title)},discipline:'虚构纪律'}),'bbtrading-account-flow-columns-v1:binance':'[228,104,104,120,144]'};await window.bbTradingBackup.restore(value);localStorage.setItem('bb-investment-llm',JSON.stringify({provider:'openai-compatible',baseURL:'https://example.com/v1',model:'synthetic-model',apiKey:'SYNTHETIC-PRIVATE-AI'}));})()`);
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
 {
  await evaluate("document.querySelector('a[href=\"/settings/help\"]').click()");await wait("Boolean(document.querySelector('[aria-label=使用文档]'))");
  assert.equal(await evaluate("document.body.textContent.includes('数据导入与换电脑')"),true);
  assert.equal(await evaluate("document.body.textContent.includes('mailto:')"),false);
  await evaluate("document.querySelector('a[href=\"/settings/about\"]').click()");await wait("[...document.querySelectorAll('summary')].some(x=>x.textContent==='BBLife复用内容许可')");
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
  console.log(JSON.stringify({defaultBackupPage:true,fiveNavigationItems:true,actualDataLocations:true,helpDocument:true,aboutLicenses:true,noOverview:true,lightAndDark:true,mobileNoPageOverflow:true}));
 }
 {
 await send("Emulation.setDeviceMetricsOverride",{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
 await seed("原卡");
 const aiBefore=await evaluate("localStorage.getItem('bb-investment-llm')");
 await evaluate("document.querySelector('a[href=\"/settings/ai\"]').click()");await wait("Boolean(document.querySelector('[aria-label=\"AI 配置类型\"]'))");
 assert.equal(await evaluate("localStorage.getItem('bb-investment-llm')"),aiBefore);
 await evaluate("document.querySelector('a[href=\"/settings/data\"]').click()");await wait("Boolean(document.querySelector('input[type=file]'))");
 await click("导出数据");
 let downloaded;for(let n=0;n<100;n++){downloaded=(await fs.readdir(downloads)).find(name=>name.endsWith(".json"));if(downloaded)break;await delay(100);}assert.ok(downloaded);
 const backupFile=path.join(downloads,downloaded),backup=JSON.parse(await fs.readFile(backupFile,"utf8"));
 assert.equal(backup.format,"bbtrading-application-backup");assert.equal(backup.business.scope,'bb');
 assert.ok(backup.business.files.some(file=>file.path==='personal-accounts.json'));
 assert.equal(JSON.parse(backup.browser.localStorage['bb-investment-workspace:reflection-discipline:v1']).reflection,'原卡');
 assert.equal(Object.keys(backup.browser.indexedDB.decisions[0].images).length,1);assert.doesNotMatch(JSON.stringify(backup),/SYNTHETIC-PRIVATE/);
 await fs.writeFile(path.join(dataRoot,'personal-accounts.json'),JSON.stringify(account(-45678)));
 await fs.writeFile(path.join(dataRoot,"watch-board.json"),JSON.stringify(board("后来分组")));await seed("后来卡");
 await upload(backupFile);await click("取消");assert.equal((await capture()).indexedDB.decisions[0].title,"后来卡");assert.equal(JSON.parse(await fs.readFile(path.join(dataRoot,"watch-board.json"),"utf8")).groups[0].name,"后来分组");
 assert.deepEqual(JSON.parse(await fs.readFile(path.join(dataRoot,'personal-accounts.json'),'utf8')),account(-45678));
 await upload(backupFile);dropCommit=true;await click("确认恢复");
 await wait("Boolean(window.bbTradingBackup&&document.querySelector('input[type=file]')&&!document.querySelector('dialog[open]'))");await delay(300);await send("Page.bringToFront");
 assert.equal((await capture()).indexedDB.decisions[0].title,"原卡");
 assert.deepEqual(JSON.parse(await fs.readFile(path.join(dataRoot,'personal-accounts.json'),'utf8')),account(12345));
 assert.equal(JSON.parse((await capture()).localStorage['bb-investment-workspace:reflection-discipline:v1']).reflection,'原卡');assert.equal(JSON.parse(await fs.readFile(path.join(dataRoot,"watch-board.json"),"utf8")).groups[0].name,"原分组");
 assert.equal(await evaluate("JSON.parse(localStorage.getItem('bb-investment-llm')).apiKey==='SYNTHETIC-PRIVATE-AI'"),true);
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
 assert.deepEqual(JSON.parse(await fs.readFile(path.join(dataRoot,'personal-accounts.json'),'utf8')),account(-45678));
 await wait("[...document.querySelectorAll('button')].find(button=>button.textContent==='撤销上次导入')?.disabled");
 assert.equal(await evaluate("JSON.parse(localStorage.getItem('bb-investment-llm')).apiKey==='SYNTHETIC-PRIVATE-AI'"),true);
 await upload(backupFile);await click("确认恢复");await delay(400);await wait("Boolean(window.bbTradingBackup&&document.querySelector('input[type=file]')&&!document.querySelector('dialog[open]'))");await send("Page.bringToFront");
 const legacy=structuredClone(backup.browser);delete legacy.preferencesVersion;delete legacy.bbPreferencesVersion;legacy.localStorage={};legacy.indexedDB.decisions[0].title="旧版卡";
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
 const report={bbAccountsRoundTrip:true,bbAccountUndo:true,reflectionAndImages:true,fiveCategories:true,downloadExcludesKeys:true,cancelNoChanges:true,fullRestore:true,undoImportRestoresBrowserAndBusiness:true,undoCancelNoChanges:true,undoDisabledAfterSuccess:true,lostCommitResponseConfirmed:true,oldBackupKeepsBusinessAndNewPreferences:true,browserFailureRollback:true,preRestoreProtection:true,credentialsUnchanged:true,interruptedPrepareRecoverable:true,syntheticDataOnly:true};
 await fs.writeFile(path.join(artifacts,"report.json"),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }
}finally{socket?.close();child.kill();server.closeAllConnections();api.closeAllConnections();await Promise.all([new Promise(resolve=>server.close(resolve)),new Promise(resolve=>api.close(resolve))]);}
