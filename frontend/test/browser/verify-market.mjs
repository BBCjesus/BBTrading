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
const artifacts = path.join(repo, ".local/market-verification");
const outDir = path.join(artifacts, "dist");
const chrome = process.env.BBTRADING_TEST_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
await fs.mkdir(artifacts, { recursive: true });
await build({ configFile: false, root: here, plugins: [react()], logLevel: "error",
  resolve: { alias: { "@": path.join(repo, "frontend/src/verticals/finance") } },
  build: { outDir, emptyOutDir: false, rollupOptions: { input: path.join(here, "market.html") } } });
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

  const url = `http://127.0.0.1:${server.address().port}/market.html`;
  await send("Page.navigate", {url}); await delay(500);
  assert.deepEqual(await evaluate("[...document.querySelectorAll('h3')].map(x=>x.textContent)"), ["A股","亚太","美股","币安合约","商品宏观","其他"]);
  for (const name of ["沪深300","纳斯达克100","创业板50","科创50","SQQQUSDT"]) assert.ok(await evaluate(`document.body.textContent.includes(${JSON.stringify(name)})`));
  await evaluate("[...document.querySelectorAll('button')].find(x=>x.textContent==='管理标的').click()");
  assert.equal(await evaluate("document.querySelector('button[type=submit]').disabled"),true);
  await evaluate("document.querySelector('input[aria-label=\"搜索要加入全球市场的标的\"]').focus()");
  await send("Input.insertText",{text:"ss"}); await delay(650);
  assert.equal(await evaluate("document.querySelector('button[type=submit]').disabled"),true);
  await evaluate("document.querySelector('[role=option]').click()"); await settled();
  assert.equal(await evaluate("document.querySelector('button[type=submit]').disabled"),false);
  assert.equal(await evaluate("JSON.parse(localStorage.getItem('bb-global-market-config:v1')).custom.length"),0);
  await evaluate("document.querySelector('button[type=submit]').click()"); await delay(200);
  let custom=await evaluate("JSON.parse(localStorage.getItem('bb-global-market-config:v1')).custom");
  assert.equal(custom[0].symbol,"600092");assert.equal(custom[0].group,"A股");
  await evaluate("document.querySelector('input[aria-label=\"搜索要加入全球市场的标的\"]').focus()");
  await send("Input.insertText",{text:"minimax"});await delay(650);
  await evaluate("[...document.querySelectorAll('[role=option]')].find(x=>x.textContent.includes('MINIMAX')).click()");await settled();
  assert.equal(await evaluate("document.querySelector('#global-market-group').value"),"币安合约");
  await evaluate("document.querySelector('button[type=submit]').click()");await delay(200);
  custom=await evaluate("JSON.parse(localStorage.getItem('bb-global-market-config:v1')).custom");
  assert.equal(custom[1].symbol,"binance:MINIMAXUSDT");assert.equal(custom[1].group,"币安合约");
  await send("Page.reload");await delay(500);
  assert.deepEqual(await evaluate("JSON.parse(localStorage.getItem('bb-global-market-config:v1')).custom"),custom);
  assert.ok(await evaluate("document.body.textContent.includes('沪深300') && document.body.textContent.includes('S*ST精密')"));
  assert.deepEqual(browserErrors,[]);
  const report={groupOrder:true,fullDefaultsPreserved:true,selectBeforeAdd:true,stockAdded:true,contractAdded:true,saveReload:true,browserErrors};
  await fs.writeFile(path.join(artifacts,"report.json"),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
} finally {socket?.close();child.kill();await new Promise(resolve=>server.close(resolve));}
