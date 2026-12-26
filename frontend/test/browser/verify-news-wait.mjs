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
const investment=process.argv.includes('--investment'),entry=investment?'investment-wait.html':'news-wait.html';
const artifacts=path.join(repo,investment?'.local/investment-wait-verification':".local/news-wait-verification"),outDir=path.join(artifacts,"dist");
await fs.mkdir(artifacts,{recursive:true});
await build({configFile:false,root:here,plugins:[react()],logLevel:"error",resolve:{alias:{"@":path.join(repo,"frontend/src/verticals/finance")}},build:{outDir,emptyOutDir:false,rollupOptions:{input:path.join(here,entry)}}});
let apiRequests=0,chatRequests=0,disconnected=0;
const useHttp=process.argv.includes('--http'),responses=[];
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,"http://localhost");
 if(useHttp&&url.pathname==='/api/chat'){
  chatRequests++;const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=JSON.parse(Buffer.concat(chunks).toString());
  responses.push({finish:()=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({session:body.session,reply:'虚构搜索结果',redacted:0,duration_ms:1}));},fail:()=>{res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'agent_policy_violation',message:'Bearer SYNTHETIC-PRIVATE-ONLY'}));}});
  res.on('close',()=>{if(!res.writableEnded)disconnected++;});return;
 }
 if(useHttp&&url.pathname==='/test/finish'){responses[Number(url.searchParams.get('index'))]?.finish();res.end('ok');return;}
 if(useHttp&&url.pathname==='/test/fail'){responses[Number(url.searchParams.get('index'))]?.fail();res.end('ok');return;}
 if(url.pathname.startsWith('/api/')){apiRequests++;res.writeHead(500).end();return;}
 const name=path.resolve(outDir,"."+url.pathname);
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
 const wait=async expression=>{for(let i=0;i<100;i++){if(await evaluate(expression))return;await delay(100);}throw Error('Timed out: '+expression);};
 const seconds="Number(document.body.textContent.match(/已等待 (\\d+) 秒/)?.[1])";
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/${entry}${useHttp?'?http=1':''}`});await send('Page.bringToFront');
 if(investment){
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
