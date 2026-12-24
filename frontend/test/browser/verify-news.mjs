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
const artifacts = path.join(repo, ".local/news-verification");
const outDir = path.join(artifacts, "dist");
const chrome = process.env.BBTRADING_TEST_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
await fs.mkdir(artifacts, { recursive: true });
await build({ configFile: false, root: here, plugins: [react()], logLevel: "error",
  resolve: { alias: { "@": path.join(repo, "frontend/src/verticals/finance") } },
  build: { outDir, emptyOutDir: false, rollupOptions: { input: path.join(here, "news.html") } } });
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



  await send('Page.bringToFront');
  await send('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/news.html?section=briefs`});await delay(500);
  assert.ok(await evaluate("document.body.textContent.includes('虚构独立资讯')"));
  assert.ok(await evaluate("window.newsTest.requests.some(url=>url.includes('/news-hub?mode=flash'))"));
  assert.equal(await evaluate("window.newsTest.requests.some(url=>/newspaper|llm|chat/.test(url))"),false);
  await evaluate("[...document.querySelectorAll('button')].find(x=>x.textContent==='刷新资讯').click()");await delay(150);
  assert.ok(await evaluate("window.newsTest.requests.some(url=>url.includes('refresh=1'))"));
  assert.deepEqual(browserErrors,[]);console.log(JSON.stringify({independentNews:true,manualRefresh:true,noPaperOrAiRequests:true,syntheticOnly:true}));
}finally{socket?.close();child.kill();await new Promise(resolve=>server.close(resolve));}
