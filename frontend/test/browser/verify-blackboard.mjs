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
const artifacts = path.join(repo, ".local/blackboard-verification");
const outDir = path.join(artifacts, "dist");
const chrome = process.env.BBTRADING_TEST_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
await fs.mkdir(artifacts, { recursive: true });
await build({ configFile: false, root: here, plugins: [react()], logLevel: "error",
  resolve: { alias: { "@": path.join(repo, "frontend/src/verticals/finance") } },
  build: { outDir, emptyOutDir: false, rollupOptions: { input: [path.join(here, "blackboard.html"), path.join(here, "bb.html")] } } });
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
  await send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/bb.html` });
  for (let i = 0; i < 100 && !await evaluate("Boolean(window.bbcheck && document.querySelector('.md-block'))"); i++) await delay(100);
  await evaluate("[...document.querySelectorAll('.md-block')].find(x=>x.textContent==='图片段').click();document.querySelector('textarea').setSelectionRange(2,2)");
  await evaluate(`(()=>{const bytes=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg=='),c=>c.charCodeAt(0));const data=new DataTransfer();data.items.add(new File([bytes],'synthetic.png',{type:'image/png'}));document.querySelector('textarea').dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));})()`);
  await delay(250);
  const saved = await evaluate("window.bbcheck.read()");
  assert.match(saved.notes.decision, /^前段\n\n图片\n!\[贴图\]\(attachment:[a-f0-9-]{36}\)\n段\n\n后段$/);
  assert.equal(Object.keys(saved.images).length, 1);
  await evaluate("document.querySelector('#outside').focus()"); await settled();
  assert.equal(await evaluate("Boolean(document.querySelector('img[src^=\"data:image/png;base64,\"]'))"), true);
  await send("Page.reload"); await delay(500);
  assert.deepEqual(await evaluate("window.bbcheck.read()"), saved);
  // Exercise bb's existing calendar excerpt menu, including editable text and selection restoration.
  await evaluate("document.querySelector('[aria-label=\"日历事件备注\"]').click()"); await settled();
  await evaluate("(()=>{const field=document.querySelector('textarea');field.setSelectionRange(0,4);field.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:100,clientY:100}));})()"); await settled();
  assert.equal(await evaluate("Boolean(document.querySelector('[data-event-capture-menu]'))"), true);
  await evaluate("[...document.querySelectorAll('[data-event-capture-menu] button')].find(x=>x.textContent.includes('添加到事件视界')).click()"); await delay(200);
  await evaluate("document.querySelector('[data-event-capture-menu] button[type=submit]').click()"); await delay(250);
  const captured = await evaluate("window.bbcheck.read()");
  assert.equal(captured.eventHorizon.branches.at(-1).entries[0].detail, "虚构摘录");
  assert.equal(captured.eventHorizon.branches.at(-1).entries[0].source, "日历关注摘录");
  assert.deepEqual(captured.notes, saved.notes);
  assert.deepEqual(captured.images, saved.images);
  assert.equal(await evaluate("document.activeElement instanceof HTMLTextAreaElement && document.activeElement.selectionEnd-document.activeElement.selectionStart"), 4);
  assert.match(await evaluate("window.bbcheck.context()"), /虚构摘录/);
  assert.match(await evaluate("window.bbcheck.context()"), /图片/);
  await send("Page.reload"); await delay(500);
  assert.deepEqual((await evaluate("window.bbcheck.read()")).eventHorizon, captured.eventHorizon);
  assert.deepEqual(browserErrors, []);
  const report = { paragraphEditing: true, otherParagraphsRendered: true, boldUndoRedo: true, saveReload: true,
    fullNoteImagePasteOffsets: true, imageRendering: true, crossParagraphReplace: true, unmountRemount: true,
    orderedListContinuation: true, bbNoteImageIndexedDBReload: true, bbCalendarExcerptMenu: true,
    bbExcerptSelectionRestored: true, bbAiContext: true, syntheticDataOnly: true, browserErrors };
  await fs.writeFile(path.join(artifacts, "report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
} finally {
  socket?.close(); child.kill(); await new Promise(resolve => server.close(resolve));
}
