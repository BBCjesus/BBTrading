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
const artifacts = path.join(repo, ".local/blackboard-verification");
const outDir = path.join(artifacts, "dist");
const chrome = process.env.BBTRADING_TEST_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
await fs.mkdir(artifacts, { recursive: true });
await build({ configFile: false, root: here, plugins: [react()], logLevel: "error",
  resolve: { alias: { "@": path.join(repo, "frontend/src/verticals/finance") } },
  build: { outDir, emptyOutDir: false, rollupOptions: { input: path.join(here, "blackboard.html") } } });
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
  const send = (method, params = {}) => new Promise((resolve, reject) => { const next = ++id; pending.set(next, { resolve, reject }); socket.send(JSON.stringify({ id: next, method, params })); });
  const evaluate = async expression => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text + ": " + result.exceptionDetails.exception?.description);
    return result.result.value;
  };
  const settled = () => delay(80);
  const key = async (name, modifiers = 0) => { await send("Input.dispatchKeyEvent", { type: "keyDown", key: name, modifiers }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: name, modifiers }); await settled(); };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/blackboard.html` });
  for (let i = 0; i < 100 && !await evaluate("Boolean(window.check && document.querySelector('h2'))"); i++) await delay(100);
  assert.equal(await evaluate("document.querySelector('h2').textContent"), "虚构标题");
  assert.equal(await evaluate("document.querySelectorAll('textarea').length"), 0);
  await evaluate("document.querySelector('.md-block').click()");
  assert.equal(await evaluate("document.querySelectorAll('textarea').length"), 1);
  assert.equal(await evaluate("document.querySelector('strong').textContent"), "粗体");
  await evaluate("document.querySelector('textarea').setSelectionRange(3,7)");
  await send("Input.insertText", { text: "新标题" }); await settled();
  await evaluate("document.querySelector('#outside').focus()"); await settled();
  assert.equal(await evaluate("document.querySelector('h2').textContent"), "新标题");
  assert.match(await evaluate("window.check.source"), /第二段末尾/);
  await evaluate("[...document.querySelectorAll('.md-block')].find(x=>x.querySelector('strong')).click()");
  await evaluate("document.querySelector('textarea').setSelectionRange(0,3)");
  await key("b", 2);
  assert.match(await evaluate("window.check.source"), /\*\*第一段\*\*/);
  await key("z", 2);
  assert.doesNotMatch(await evaluate("window.check.source"), /\*\*第一段\*\*/);
  await key("y", 2);
  assert.match(await evaluate("window.check.source"), /\*\*第一段\*\*/);
  await evaluate("document.querySelector('#outside').focus()");
  await send("Page.reload"); await delay(300); await send("Page.bringToFront");
  assert.match(await evaluate("window.check.source"), /新标题/);

  await evaluate("window.check.reset('前段\\n\\n图片段\\n\\n后段')"); await settled();
  await evaluate("[...document.querySelectorAll('.md-block')].find(x=>x.textContent==='图片段').click();document.querySelector('textarea').setSelectionRange(2,2)");
  await evaluate("(()=>{const data=new DataTransfer();data.items.add(new File(['test'],'synthetic.png',{type:'image/png'}));document.querySelector('textarea').dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));})()"); await settled();
  const pasted = await evaluate("({source:window.check.source,paste:window.check.paste})");
  assert.equal(pasted.paste.value, "前段\n\n图片段\n\n后段");
  assert.equal(pasted.paste.start, 6);
  assert.match(pasted.source, /^前段\n\n图片\n!\[虚构图片\]\(attachment:test\)\n段\n\n后段$/);
  await evaluate("document.querySelector('#outside').focus()"); await settled();
  assert.equal(await evaluate("Boolean(document.querySelector('[data-test-image]'))"), true);

  await evaluate("window.check.reset('## 标题\\n\\n跨段文本\\n\\n保留末段')"); await settled();
  await evaluate("(()=>{const host=document.querySelector('.blackboard-markdown');const a=host.querySelector('h2').firstChild;const b=[...host.querySelectorAll('p')].find(x=>x.textContent==='跨段文本').firstChild;host.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:10,clientY:10}));const range=document.createRange();range.setStart(a,0);range.setEnd(b,2);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);document.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,clientX:50,clientY:50}));})()"); await settled();
  assert.equal(await evaluate("document.querySelectorAll('textarea').length"), 1);
  await send("Input.insertText", { text: "跨段替换" }); await settled();
  assert.match(await evaluate("window.check.source"), /跨段替换/);
  assert.match(await evaluate("window.check.source"), /保留末段/);
  await evaluate("window.check.toggle()"); await settled();
  await evaluate("window.check.toggle()"); await settled();
  assert.equal(await evaluate("document.querySelectorAll('.blackboard-markdown').length"), 1);
  await evaluate("window.check.reset('')"); await settled();
  await evaluate("document.querySelector('.md-block').click()");
  await send("Input.insertText", {text:"1. "}); await settled();
  await key("Enter");
  assert.equal(await evaluate("window.check.source"), "1. \n2. ", "an empty first ordered item must keep its number on Enter");
  await send("Input.insertText", {text:"第二项"}); await settled();
  await key("Enter");
  assert.equal(await evaluate("document.querySelector('textarea').value"), "1. \n2. 第二项\n3. ");
  await evaluate("document.querySelector('#outside').focus()"); await settled();
  assert.equal(await evaluate("document.querySelectorAll('ol li').length"), 3);
  await send("Page.reload"); await delay(300); await send("Page.bringToFront");
  assert.equal(await evaluate("window.check.source"), "1. \n2. 第二项\n3. ");
  assert.deepEqual(browserErrors, []);
  const report = { paragraphEditing: true, otherParagraphsRendered: true, boldUndoRedo: true, saveReload: true,
    fullNoteImagePasteOffsets: true, imageRendering: true, crossParagraphReplace: true, unmountRemount: true,
    orderedListContinuation: true, syntheticDataOnly: true, browserErrors };
  await fs.writeFile(path.join(artifacts, "report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
} finally {
  socket?.close(); child.kill(); await new Promise(resolve => server.close(resolve));
}
