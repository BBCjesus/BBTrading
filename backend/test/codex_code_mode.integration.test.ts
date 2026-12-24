import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { codexArgs, CodexEventStream } from "../src/local_agent_runtime.ts";

// Opt-in native CLI check. A fresh CODEX_HOME and loopback Responses fixture ensure no login or model service is used.
test("Codex 原生离线编排：只可执行白名单 MCP，不能使用文件、命令或其他 MCP", {
  skip: !process.env.BBTRADING_CODEX_OFFLINE_BIN, timeout: 30_000,
}, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bb-codex-offline-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const fixture = path.join(root, "tools.mjs");
  fs.writeFileSync(fixture, `
import readline from 'node:readline';
for await (const line of readline.createInterface({input:process.stdin})) {
  const req=JSON.parse(line); if(req.id===undefined)continue;
  let result={};
  if(req.method==='initialize')result={protocolVersion:'2024-11-05',capabilities:{tools:{}},serverInfo:{name:'synthetic',version:'1'}};
  if(req.method==='tools/list')result={tools:['allowed','forbidden'].map(name=>({name,description:'Synthetic '+name,inputSchema:{type:'object',properties:{}}}))};
  if(req.method==='tools/call')result={content:[{type:'text',text:'SYNTHETIC_'+req.params.name}]};
  process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:req.id,result})+'\\n');
}`);
  const code = `text({tools:Object.keys(tools),process:typeof process,require:typeof require,fetch:typeof fetch,
patch:typeof tools.apply_patch,shell:typeof tools.exec_command,resources:typeof tools.read_mcp_resource,clock:typeof tools.clock__curr_time,
forbidden:typeof tools.mcp__vra__forbidden});
text(await tools.mcp__vra__allowed({}));
try {await tools.mcp__vra__forbidden({});} catch {text('FORBIDDEN_REJECTED');}
try {await tools.apply_patch('synthetic');} catch {text('PATCH_REJECTED');}`;
  let requests = 0;
  const toolOutputs: string[] = [];
  const server = http.createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw) as { input?: Array<{ type: string; output?: unknown }> };
    toolOutputs.push(...(body.input ?? []).filter((item) => item.type.endsWith("tool_call_output")).map((item) => JSON.stringify(item.output)));
    const item = requests++ === 0
      ? { id: "call1", type: "custom_tool_call", call_id: "call1", name: "exec", input: code, namespace: "functions" }
      : { id: "msg1", type: "message", role: "assistant", content: [{ type: "output_text", text: "OFFLINE_COMPLETE" }] };
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    for (const event of [
      { type: "response.created", response: { id: `r${requests}`, status: "in_progress", output: [] } },
      { type: "response.output_item.added", output_index: 0, item },
      { type: "response.output_item.done", output_index: 0, item },
      { type: "response.completed", response: { id: `r${requests}`, status: "completed", output: [item], usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } } },
    ]) res.write(`data: ${JSON.stringify(event)}\n\n`);
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const mcp = { serverName: "vra", command: process.execPath, args: [fixture], env: {}, allowedTools: ["mcp__vra__allowed"] };
  const args = codexArgs("Synthetic offline test only", root, { model: "gpt-6.1-sol", controlledMcp: mcp });
  args.push("-c", 'model_provider="fixture"', "-c",
    `model_providers.fixture={name="Offline fixture",base_url="http://127.0.0.1:${address.port}/v1",wire_api="responses",requires_openai_auth=false,request_max_retries=0,stream_max_retries=0}`,
    "--disable", "responses_websockets_v2");
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => /^(SystemRoot|windir|ComSpec|PATHEXT|TEMP|TMP|PATH)$/i.test(key)));
  env.CODEX_HOME = root;
  const child = spawn(process.env.BBTRADING_CODEX_OFFLINE_BIN!, args, { cwd: root, env, windowsHide: true });
  t.after(() => child.kill());
  let stdout = "", stderr = "";
  child.stdout.on("data", (data) => { stdout += data; });
  child.stderr.on("data", (data) => { stderr += data; });
  child.stdin.end("Synthetic tool routing check");
  const timer = setTimeout(() => child.kill(), 25_000);
  const exit = await new Promise<number | null>((resolve, reject) => { child.on("exit", resolve); child.on("error", reject); });
  clearTimeout(timer);
  assert.equal(exit, 0, stderr);
  assert.equal(requests, 2);
  const output = toolOutputs.join("\n");
  assert.match(output, /SYNTHETIC_allowed/);
  assert.match(output, /FORBIDDEN_REJECTED/);
  assert.match(output, /PATCH_REJECTED/);
  const outputText = JSON.parse(toolOutputs[0]) as Array<{ type: string; text: string }>;
  const surface = JSON.parse(outputText.find((item) => item.text.startsWith('{"tools":'))!.text);
  assert.deepEqual(surface.tools, ["mcp__vra__allowed"]);
  for (const key of ["process", "require", "fetch", "patch", "shell", "resources", "clock", "forbidden"]) assert.equal(surface[key], "undefined", key);
  const stream = new CodexEventStream(mcp);
  for (const line of stdout.split("\n")) assert.equal(stream.push(line), null, line);
  assert.equal(stream.result(), "OFFLINE_COMPLETE");
});
