// Synthetic pending requests, virtual clock, isolated browser. No model/API access.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import react from "@vitejs/plugin-react";
const here=path.dirname(fileURLToPath(import.meta.url)),repo=path.resolve(here,"../../..");
const capture=process.argv.includes('--capture'),investment=process.argv.includes('--investment'),entry=capture?'event-capture.html':investment?'investment-wait.html':'news-wait.html';
const artifacts=path.join(repo,capture?'.local/event-capture-verification':investment?'.local/investment-wait-verification':".local/news-wait-verification"),outDir=path.join(artifacts,"dist");
await fs.mkdir(artifacts,{recursive:true});
await build({configFile:false,root:here,plugins:[react()],logLevel:"error",resolve:{alias:{"@":path.join(repo,"frontend/src/verticals/finance")}},build:{outDir,emptyOutDir:false,rollupOptions:{input:path.join(here,entry)}}});
let apiRequests=0,chatRequests=0,disconnected=0;
const useHttp=process.argv.includes('--http'),responses=[];
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,"http://localhost");
 if(capture&&['/api/watch-board','/api/news-watch'].includes(url.pathname)){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({items:[],groups:[]}));return;}
 if(capture&&url.pathname==='/api/news-hub'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({items:[{id:'news',title:'虚构国内资讯',body:'虚构资讯正文',time:new Date().toISOString(),source:'虚构来源',url:'https://example.com/news',important:true,kind:'flash'}],sources:[{source:'虚构来源',ok:true}],fetched_at:Date.now()}));return;}
 if(useHttp&&url.pathname==='/api/chat'){
  chatRequests++;const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=JSON.parse(Buffer.concat(chunks).toString());
  responses.push({finish:()=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({session:body.session,reply:'虚构搜索结果',redacted:0,duration_ms:1}));},fail:()=>{res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'agent_policy_violation',message:'Bearer SYNTHETIC-PRIVATE-ONLY'}));}});
  res.on('close',()=>{if(!res.writableEnded)disconnected++;});return;
 }
 if(useHttp&&url.pathname==='/test/finish'){responses[Number(url.searchParams.get('index'))]?.finish();res.end('ok');return;}
 if(useHttp&&url.pathname==='/test/fail'){responses[Number(url.searchParams.get('index'))]?.fail();res.end('ok');return;}
 if(url.pathname.startsWith('/api/')){apiRequests++;if(capture)console.log('Unexpected fixture request: '+url.pathname);res.writeHead(500).end();return;}
 const name=capture&&!url.pathname.startsWith('/assets/')?path.join(outDir,entry):path.resolve(outDir,"."+url.pathname);
 if(!name.startsWith(outDir+path.sep)){res.writeHead(403).end();return;}
 try{res.setHeader("Content-Type",name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':'text/html');res.end(await fs.readFile(name));}catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const profile=await fs.mkdtemp(path.join(artifacts,"profile-"));
const chrome=spawn("C:/Program Files/Google/Chrome/Application/chrome.exe",["--headless=new","--disable-gpu","--no-first-run","--no-default-browser-check","--disable-extensions","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{windowsHide:true,stdio:"ignore"});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));let socket;
try{
 let port;for(let i=0;i<100;i++){try{port=Number((await fs.readFile(path.join(profile,"DevToolsActivePort"),"utf8")).split('\n')[0]);break;}catch{await delay(100);}}
 assert.ok(port);const target=await(await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT'})).json();
 socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
 let next=0;const pending=new Map(),errors=[];
 socket.onmessage=event=>{const value=JSON.parse(event.data);if(value.method==='Runtime.exceptionThrown')errors.push(value.params.exceptionDetails.text);if(value.id){const item=pending.get(value.id);pending.delete(value.id);value.error?item.reject(value.error):item.resolve(value.result);}};
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++next;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);return result.result.value;};
 const wait=async expression=>{for(let i=0;i<100;i++){if(await evaluate(expression))return;await delay(100);}if(capture)console.log(JSON.stringify({body:await evaluate('document.body.textContent.slice(0,2000)'),errors}));throw Error('Timed out: '+expression);};
 const seconds="Number(document.body.textContent.match(/已等待 (\\d+) 秒/)?.[1])";
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:`http://127.0.0.1:${server.address().port}${capture?'/investment':'/'+entry+(useHttp?'?http=1':'')}`});await send('Page.bringToFront');
 if(capture){
  const click=text=>evaluate(`[...document.querySelectorAll('button')].find(button=>button.textContent===${JSON.stringify(text)}).click()`);
  const setInput=(selector,value)=>evaluate(`(()=>{const input=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  const excerpt=async text=>{
   await evaluate(`(()=>{const node=[...document.querySelectorAll('p,a,h2,h3,h4,span')].find(node=>node.children.length===0&&node.textContent===${JSON.stringify(text)});if(!node)throw Error('Missing excerpt');const range=document.createRange();range.selectNodeContents(node);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);node.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:120,clientY:150}));})()`);
   await wait("document.querySelectorAll('[data-event-capture-menu]').length===1");
   await click('添加到事件视界 →');await wait("Boolean(document.querySelector('[data-event-capture-menu] select'))");
  };
  const select=async(index,value)=>evaluate(`(()=>{const input=document.querySelectorAll('[data-event-capture-menu] select')[${index}];input.value=${JSON.stringify(value)};input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  const card=()=>evaluate("window.captureCheck.read().then(rows=>rows.find(row=>row.id==='a'))");
  await wait("Boolean(document.querySelector('[aria-label=事件视界] input[name=topic]'))");
  await setInput('[aria-label=事件视界] input[name=topic]','虚构主题A');await click('创建导图');
  await wait("Boolean(document.querySelector('[aria-label=事件视界导图]'))");
  await excerpt('虚构投研回答');
  assert.equal(await evaluate("document.querySelector('[data-event-capture-menu]').textContent.includes('已完成主题')"),false);
  await select(0,'a');await click('添加摘录');
  await wait("!document.querySelector('[data-event-capture-menu]')&&document.body.textContent.includes('已添加到 虚构主题A / 待整理')");
  await wait("[...document.querySelectorAll('[aria-label=事件视界导图] button')].some(node=>node.textContent==='虚构投研回答')");
  assert.equal((await card()).eventHorizon.branches[0].entries[0].detail,'虚构投研回答');
  await setInput('input[aria-label=决策名称]','摘录后继续编辑');await evaluate("document.querySelector('input[aria-label=决策名称]').dispatchEvent(new FocusEvent('focusout',{bubbles:true}))");
  await wait("document.querySelector('[aria-label=切换决策]').textContent.includes('摘录后继续编辑')");
  await click('虚构进行中C');await click('摘录后继续编辑');await send('Page.reload');await delay(300);
  await wait("Boolean(window.captureCheck)&&document.querySelector('[aria-label=事件视界]')?.textContent.includes('虚构投研回答')");
  assert.equal((await card()).eventHorizon.branches[0].entries.length,1);
  await evaluate("document.querySelector('a[href=\"/news\"]').click()");await wait("document.body.textContent.includes('虚构国内资讯')");
  await excerpt('虚构国内资讯');await select(0,'a');await click('添加摘录');await wait("!document.querySelector('[data-event-capture-menu]')");
  await click('资讯搜索');await wait("document.body.textContent.includes('资讯搜索虚构回答')");
  await excerpt('虚构资料链接');await select(0,'c');await select(1,'branch');await select(2,'parent');await click('添加摘录');
  await wait("!document.querySelector('[data-event-capture-menu]')");
  const c=await evaluate("window.captureCheck.read().then(rows=>rows.find(row=>row.id==='c'))");
  assert.equal(c.eventHorizon.branches[0].entries[0].children[0].url,'https://example.com/evidence');
  assert.equal(c.eventHorizon.branches[0].entries[0].children[0].source,'资讯搜索摘录');
  const before=JSON.stringify(await card());await excerpt('资讯搜索虚构回答');await click('取消');assert.equal(JSON.stringify(await card()),before);
  await evaluate("document.querySelector('a[href=\"/investment\"]').click()");await wait("document.querySelector('[aria-label=事件视界]')?.textContent.includes('虚构国内资讯')");
  const native=await evaluate("(()=>{window.getSelection().removeAllRanges();const input=document.querySelector('input[aria-label=决策名称]');input.focus();input.select();const event=new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2});input.dispatchEvent(event);return !event.defaultPrevented&&!document.querySelector('[data-event-capture-menu]');})()");
  await click('虚构进行中C');
  await wait("Boolean(document.querySelector('[aria-label=附带事件视界]'))");
  assert.equal(await evaluate("document.querySelector('[aria-label=附带事件视界]').checked"),false);
  await evaluate("(()=>{const summary=document.querySelector('[aria-label=查看本轮随问题发送的当前决策卡上下文]');if(!summary.parentElement.open)summary.click();document.querySelector('[aria-label=附带事件视界]').click();})()");
  await wait("Boolean(document.querySelector('[aria-label=本轮事件视界分支]'))");
  await evaluate("[...document.querySelectorAll('[aria-label=本轮事件视界分支] label')].find(label=>label.textContent==='排除测试分支').querySelector('input').click()");
  const preview=await evaluate("document.querySelector('[aria-label=本轮资料预览]').textContent");
  assert.match(preview,/另一个主题|原条目/);assert.ok(preview.includes('https://example.com/evidence'));assert.doesNotMatch(preview,/不应随轮发送|排除内容|虚构主题A/);
  await send('Page.reload');await delay(300);
  await wait("Boolean(window.captureCheck)&&Boolean(document.querySelector('[aria-label=附带事件视界]')?.checked)");
  assert.equal(await evaluate("[...document.querySelectorAll('[aria-label=本轮事件视界分支] label')].find(label=>label.textContent==='排除测试分支').querySelector('input').checked"),false);
  const ask=async()=>{
   await evaluate("(()=>{const input=document.querySelector('textarea[placeholder=\"输入问题，回车发送\"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,'虚构上下文问题');input.dispatchEvent(new Event('input',{bubbles:true}));})()");await click('发送');
  };
  await ask();await wait("window.captureCheck.sent.length===1&&document.body.textContent.includes('虚构上下文验证回答')");
  const payload=await evaluate("window.captureCheck.sent[0]");assert.ok(payload.includes('事件视界主题：另一个主题'));assert.ok(payload.includes('https://example.com/evidence'));assert.doesNotMatch(payload,/不应随轮发送|排除内容|虚构主题A/);
  await evaluate("(()=>{const summary=document.querySelector('[aria-label=查看本轮随问题发送的当前决策卡上下文]');if(!summary.parentElement.open)summary.click();document.querySelector('[aria-label=附带事件视界]').click();})()");
  await ask();await wait("window.captureCheck.sent.length===2");
  assert.doesNotMatch(await evaluate("window.captureCheck.sent[1]"),/事件视界主题|另一个主题|虚构资料链接/);
  assert.equal(native,true);assert.equal(apiRequests,0);assert.deepEqual(errors,[]);
  const report={actualPublicRouter:true,mapCreatedAndPersisted:true,investmentAnswerCaptured:true,samePageEditPreservesCapture:true,completedTargetsExcluded:true,newsCaptured:true,searchAnswerLinkCaptured:true,branchAndParentSelection:true,cancelDoesNotSave:true,nestedMenusDoNotDuplicate:true,nativeInputMenuPreserved:true,horizonContextDefaultOff:true,branchSelectionPersists:true,previewMatchesSentContext:true,uncheckStopsContext:true,noRealModelCalls:true};
  await fs.writeFile(path.join(artifacts,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }else if(investment){
  const click=async text=>evaluate(`[...document.querySelectorAll('button')].find(node=>node.textContent.trim()===${JSON.stringify(text)}).click()`);
  const ask=async()=>{await evaluate("(()=>{const input=document.querySelector('textarea[placeholder=\"输入问题，回车发送\"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,'虚构问题');input.dispatchEvent(new Event('input',{bubbles:true}));})()");await click('发送');};
  await wait("Boolean(document.querySelector('textarea[placeholder=\"输入问题，回车发送\"]'))");
  await ask();await wait(seconds+'===0');
  await evaluate('window.check.advance(23000)');await wait(seconds+'===23');
  await click('虚构卡B');await ask();await wait(seconds+'===0');
  await evaluate('window.check.advance(5000)');await click('虚构卡A');await wait(seconds+'===28');
  await evaluate("document.querySelector('#switch-column').click()");await wait("!document.querySelector('[aria-label=切换决策]')");
  await evaluate("window.check.advance(12000);document.querySelector('#switch-column').click()");await wait(seconds+'===40');
  assert.equal(await evaluate('window.check.calls()'),2);
  await evaluate('window.check.finish(0)');await wait("document.body.textContent.includes('虚构投研回答')&&!document.body.textContent.includes('已等待')");
  await ask();await wait(seconds+'===0');assert.equal(await evaluate('window.check.calls()'),3);
  assert.equal(apiRequests,0);assert.deepEqual(errors,[]);
  const report={actualInvestmentPage:true,cardSwitchKeepsElapsed:true,pageSwitchKeepsElapsed:true,independentCardTimers:true,noDuplicateRequests:true,newRequestStartsAtZero:true,syntheticOnly:true};
  await fs.writeFile(path.join(artifacts,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }else{
 await wait(seconds+'===7');
 await evaluate('window.check.advance(23000)');await wait(seconds+'===30');
 await evaluate("[...document.querySelectorAll('[role=tab]')].find(node=>node.textContent==='主题B').click()");await wait(seconds+'===23');
 await evaluate("window.check.advance(5000);[...document.querySelectorAll('[role=tab]')].find(node=>node.textContent==='主题A').click()");await wait(seconds+'===35');
 assert.equal(useHttp?chatRequests:await evaluate('window.check.calls()'),2);
 await evaluate("document.querySelector('#switch-column').click()");await wait("!document.querySelector('[aria-label=资讯搜索]')");
 await evaluate("window.check.advance(12000);document.querySelector('#switch-column').click()");await wait(seconds+'===47');
 assert.equal(useHttp?chatRequests:await evaluate('window.check.calls()'),2);assert.equal(disconnected,0);
 await evaluate('window.check.finish(0)');await wait("document.body.textContent.includes('虚构搜索结果')&&!document.body.textContent.includes('已等待')");
 await evaluate("[...document.querySelectorAll('button')].find(node=>node.textContent==='再次检索').click()");await wait(seconds+'===0');
 if(useHttp){for(let i=0;i<30&&chatRequests<3;i++)await delay(100);}
 assert.equal(useHttp?chatRequests:await evaluate('window.check.calls()'),3);assert.equal(disconnected,0);assert.equal(apiRequests,0);assert.deepEqual(errors,[]);
 if(useHttp){
  await evaluate("fetch('/test/fail?index=2').then(response=>response.text())");await wait("document.body.textContent.includes('agent_policy_violation')");
  assert.equal(await evaluate("document.body.textContent.includes('SYNTHETIC-PRIVATE-ONLY')"),false);
  await evaluate("document.querySelector('#switch-column').click()");await wait("!document.querySelector('[aria-label=资讯搜索]')");
  await evaluate("document.querySelector('#switch-column').click()");await wait("document.body.textContent.includes('agent_policy_violation')");
  assert.equal(chatRequests,3);
 }
 const report={requestStartTime:true,independentRunTimers:true,tabSwitchDoesNotRestart:true,columnSwitchKeepsElapsed:true,newRequestStartsAtZero:true,syntheticHttpRequests:useHttp,noRequestDisconnection:true,failureMetadataSurvivesSwitch:useHttp,sensitiveErrorTextHidden:useHttp,noRealModelOrApi:true};
 await fs.writeFile(path.join(artifacts,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }
}finally{socket?.close();chrome.kill();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
