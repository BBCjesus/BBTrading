// Isolated real-browser checks; no user profile, application API, model, or business data.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import react from "@vitejs/plugin-react";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../../..");
process.chdir(path.join(repo, "frontend"));
const artifacts = path.join(repo, ".local/newspaper-verification");
const outDir = path.join(artifacts, "dist");
const chrome = process.env.BBTRADING_TEST_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
await fs.mkdir(artifacts, { recursive: true });
await build({ configFile: false, root: here, plugins: [react()], logLevel: "error",
  resolve: { alias: { "@": path.join(repo, "frontend/src/verticals/finance") } },
  build: { outDir, emptyOutDir: false, rollupOptions: { input: path.join(here, "newspaper.html") } } });
const server = http.createServer(async (request, response) => {
  const name = path.resolve(outDir, "." + new URL(request.url, "http://localhost").pathname);
  if (!name.startsWith(outDir + path.sep)) { response.writeHead(403).end(); return; }
  try {
    const content = await fs.readFile(name);
    response.setHeader("Content-Type", name.endsWith(".js") ? "application/javascript" : name.endsWith(".css") ? "text/css" : "text/html");
    response.end(content);
  } catch { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const profile = await fs.mkdtemp(path.join(artifacts, "profile-"));
const child = spawn(chrome, ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank"], { windowsHide: true, stdio: "ignore" });
let socket;
try {
  let port;
  for (let i = 0; i < 100; i++) {
    try { port = Number((await fs.readFile(path.join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0]); break; } catch { await delay(100); }
  }
  assert.ok(port, "isolated Chrome did not start");
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let id = 0;
  const pending = new Map();
  const browserErrors = [];
  socket.onmessage = message => {
    const value = JSON.parse(message.data);
    if (value.method === "Runtime.exceptionThrown") browserErrors.push(value.params.exceptionDetails.text);
    if (value.id) { const entry = pending.get(value.id); pending.delete(value.id); value.error ? entry.reject(value.error) : entry.resolve(value.result); }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const next = ++id;
    const timer = setTimeout(() => { pending.delete(next); reject(new Error("Browser command timed out: " + method)); }, 15000);
    pending.set(next, { resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); } });
    socket.send(JSON.stringify({ id: next, method, params }));
  });
  const evaluate = async expression => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text + ": " + result.exceptionDetails.exception?.description);
    return result.result.value;
  };
  const settled = () => delay(80);
  const key = async (name, modifiers = 0) => { await send("Input.dispatchKeyEvent", { type: "keyDown", key: name, modifiers }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: name, modifiers }); await settled(); };
  await send("Page.enable"); await send("Runtime.enable");


  await send('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/newspaper.html`});await delay(500);
  assert.equal(await evaluate("document.querySelector('[aria-label=自动出刊]').checked"),false);
  assert.equal(await evaluate("document.querySelector('[aria-label=出刊周期]').options.length"),5);
  assert.equal(await evaluate("window.paperTest.posts"),0);
  await evaluate("window.confirm=()=>false;document.querySelector('[aria-label=自动出刊]').click()");await settled();
  assert.equal(await evaluate("window.paperTest.plan.enabled"),false);
  await evaluate("window.confirm=()=>true;document.querySelector('[aria-label=自动出刊]').click()");await settled();
  assert.equal(await evaluate("window.paperTest.plan.enabled"),true);assert.equal(await evaluate("window.paperTest.posts"),0);
  await send('Page.reload');await delay(400);
  assert.equal(await evaluate("document.querySelector('[aria-label=自动出刊]').checked"),true);
  await evaluate("document.querySelector('[aria-label=自动出刊]').click()");await settled();
  await evaluate("(()=>{const input=document.querySelector('[aria-label=出刊周期]');input.value='2';input.dispatchEvent(new Event('change',{bubbles:true}));})()");await settled();
  assert.equal(await evaluate("window.paperTest.plan.hours"),2);assert.equal(await evaluate("window.paperTest.plan.enabled"),false);
  const click=async text=>{await evaluate(`[...document.querySelectorAll('button')].find(x=>x.textContent===${JSON.stringify(text)}).click()`);await settled();};
  await click('手动选择范围');assert.equal(await evaluate("document.querySelectorAll('dialog input[type=date]').length"),2);
  await click('取消');assert.equal(await evaluate("window.paperTest.posts"),0);
  const range=async()=>{await click('手动选择范围');await evaluate("(()=>{for(const label of ['出刊开始日期','出刊结束日期']){const input=document.querySelector('[aria-label='+label+']');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'2026-12-23');input.dispatchEvent(new Event('input',{bubbles:true}));}for(const [label,value]of [['出刊开始小时','08'],['出刊结束小时','10']]){const input=document.querySelector('[aria-label='+label+']');input.value=value;input.dispatchEvent(new Event('change',{bubbles:true}));}})()");await settled();};
  await range();await click('确认生成');assert.equal(await evaluate("window.paperTest.posts"),1);
  assert.equal(await evaluate("window.paperTest.range.start"),'2026-12-23T00:00:00.000Z');
  assert.equal(await evaluate("window.paperTest.range.end"),'2026-12-23T02:00:00.000Z');
  await range();await click('确认生成');assert.equal(await evaluate("window.paperTest.generations"),1);
  await evaluate('window.paperTest.failNext=true');await range();await click('确认生成');
  assert.equal(await evaluate("document.querySelector('[role=alert]').textContent.includes('agent_timeout')"),true);
  assert.equal(await evaluate("document.querySelector('[role=alert]').classList.contains('text-destructive')"),true);
  const failedPosts=await evaluate('window.paperTest.posts');await delay(2200);assert.equal(await evaluate('window.paperTest.posts'),failedPosts);
  for(const name of ['日报','周报']) {
    await click(name);
    assert.equal(await evaluate("document.querySelector('[aria-label=自动出刊]')"),null);
    assert.equal(await evaluate("document.querySelector('[aria-label=出刊周期]')"),null);
    assert.equal(await evaluate(`document.querySelector('[aria-label=${name}自动出刊]').checked`),false);
    assert.equal(await evaluate(`document.querySelector('[aria-label=${name}出刊时间]').value`),name==='日报'?'09:00':'22:00');
    if(name==='周报')assert.equal(await evaluate("document.querySelector('[aria-label=周报出刊星期]').value"),'0');
    await evaluate(`window.confirm=()=>false;document.querySelector('[aria-label=${name}自动出刊]').click()`);await settled();
    assert.equal(await evaluate(`document.querySelector('[aria-label=${name}自动出刊]').checked`),false);
    assert.match(await evaluate('document.body.textContent'),/本刊自动出刊未开启/);
    assert.equal(await evaluate("document.body.textContent.includes('agent_timeout')||[...document.querySelectorAll('button')].some(x=>x.textContent==='查看本期')"),false);
    assert.equal(await evaluate(`document.querySelector('[aria-label=${name}出刊时间]').options.length`),24);
    await evaluate(`(()=>{const input=document.querySelector('[aria-label=${name}出刊时间]');input.value='10:00';input.dispatchEvent(new Event('change',{bubbles:true}));})()`);await settled();
    if(name==='周报'){await evaluate("(()=>{const input=document.querySelector('[aria-label=周报出刊星期]');input.value='5';input.dispatchEvent(new Event('change',{bubbles:true}));})()");await settled();}
    await evaluate(`window.confirm=()=>true;document.querySelector('[aria-label=${name}自动出刊]').click()`);await settled();
    assert.equal(await evaluate(`document.querySelector('[aria-label=${name}自动出刊]').checked`),true);
    assert.ok(await evaluate("[...document.querySelectorAll('button')].some(x=>x.textContent==='手动选择范围')"));
    await click('手动选择范围');assert.equal(await evaluate("Boolean(document.querySelector('dialog[open]'))"),true);await click('取消');
  }
  await click('时报');assert.equal(await evaluate("document.querySelector('[aria-label=出刊周期]').value"),'2');
  await evaluate("document.querySelector('[aria-label=自动出刊]').click()");await settled();
  assert.equal(await evaluate('window.paperTest.plan.enabled&&window.paperTest.fixed.daily.enabled&&window.paperTest.fixed.weekly.enabled'),true);
  assert.match(await evaluate('document.body.textContent'),/下次自动出刊：2026-12-23 18:00/);
  await range();await click('确认生成');assert.equal(await evaluate('window.paperTest.plan.enabled&&window.paperTest.fixed.daily.enabled&&window.paperTest.fixed.weekly.enabled'),true);
  await send('Page.reload');await delay(400);await click('日报');assert.equal(await evaluate("document.querySelector('[aria-label=日报自动出刊]').checked"),true);assert.equal(await evaluate("document.querySelector('[aria-label=日报出刊时间]').value"),'10:00');
  await click('周报');assert.equal(await evaluate("document.querySelector('[aria-label=周报自动出刊]').checked"),true);assert.equal(await evaluate("document.querySelector('[aria-label=周报出刊星期]').value"),'5');assert.equal(await evaluate('window.paperTest.posts'),0);
  await evaluate("sessionStorage.setItem('synthetic-active-task',JSON.stringify({id:'synthetic-running',edition:'daily',state:'generating',startedAt:Date.now(),message:'虚构日报正在编写'}))");
  await send('Page.reload');await delay(400);
  assert.equal(await evaluate("[...document.querySelectorAll('button')].some(x=>x.textContent==='正在出刊…')"),false);
  await click('日报');assert.equal(await evaluate("[...document.querySelectorAll('button')].some(x=>x.textContent==='正在出刊…')"),true);
  await click('时报');assert.equal(await evaluate("[...document.querySelectorAll('button')].some(x=>x.textContent==='手动选择范围')"),true);
  await click('手动选择范围');assert.match(await evaluate("document.querySelector('[role=alert]').textContent"),/日报.*正在出刊/);
  await click('周报');assert.equal(await evaluate("[...document.querySelectorAll('button')].some(x=>x.textContent==='正在出刊…')"),false);assert.equal(await evaluate('window.paperTest.posts'),0);
  assert.equal(await evaluate("document.body.textContent.includes('虚构日报正在编写')||[...document.querySelectorAll('button')].some(x=>x.textContent==='查看本期')"),false);
  for(const state of ['completed','failed']){
    await evaluate(`sessionStorage.setItem('synthetic-active-task',JSON.stringify({id:'synthetic-result',edition:'daily',state:${JSON.stringify(state)},issueId:'synthetic-daily',startedAt:Date.now(),message:'仅日报可见的结果',...( ${JSON.stringify(state)}==='failed'?{errorCode:'agent_timeout'}:{})}))`);
    await send('Page.reload');await delay(400);
    assert.equal(await evaluate("document.body.textContent.includes('仅日报可见的结果')||[...document.querySelectorAll('button')].some(x=>x.textContent==='查看本期')"),false);
    await click('日报');assert.equal(await evaluate("document.body.textContent.includes('仅日报可见的结果')"),true);
    assert.equal(await evaluate("[...document.querySelectorAll('button')].some(x=>x.textContent==='查看本期')"),state==='completed');
    await click('时报');assert.equal(await evaluate("document.body.textContent.includes('仅日报可见的结果')||document.body.textContent.includes('agent_timeout')||[...document.querySelectorAll('button')].some(x=>x.textContent==='查看本期')"),false);
    await click('周报');
  }
  await evaluate("sessionStorage.setItem('synthetic-paper-plan',JSON.stringify({enabled:false,hours:24,anchor:'06:30'}))");
  await send('Page.reload');await delay(400);await click('时报');
  assert.equal(await evaluate("document.querySelector('[aria-label=出刊周期]').value"),'24');
  assert.match(await evaluate("document.querySelector('[aria-label=出刊周期]').selectedOptions[0].textContent"),/旧日报计划/);
  await evaluate("(()=>{const input=document.querySelector('[aria-label=出刊周期]');input.value='4';input.dispatchEvent(new Event('change',{bubbles:true}));})()");await settled();
  assert.equal(await evaluate("window.paperTest.plan.anchor"),'06:30');assert.equal(await evaluate("window.paperTest.plan.enabled"),false);
  assert.deepEqual(browserErrors,[]);
  const report={defaultOff:true,fiveHourlyCycles:true,independentDailyWeekly:true,weeklyDaySelection:true,threePlansTogether:true,manualPreservesPlans:true,editionScopedProgress:true,editionScopedCompletionAndFailure:true,otherEditionBusyNotice:true,enableRequiresConfirmation:true,enableDoesNotGenerate:true,persistence:true,legacy24AndAnchorPreserved:true,cycleDoesNotEnable:true,cancelDoesNotGenerate:true,rangeTimezone:true,manualSubmission:true,deduplication:true,visibleFailureCode:true,noAutomaticRetry:true,syntheticOnly:true,browserErrors};
  await fs.writeFile(path.join(artifacts,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{socket?.close();child.kill();await new Promise(resolve=>server.close(resolve));}
