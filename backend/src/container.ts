import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { initializeContainer, containerEnv, readClaudeToken } from "./container_runtime.ts";
import { createContainerWeb } from "./container_web.ts";
import { waitUntilReady } from "./startup.ts";
import { loadProductConfig } from "./productConfig.ts";
import { localSubscriptionEnv, findExecutable, executableInvocation, type LocalAgentId } from "./local_agent_runtime.ts";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const API_PORT = 8765;

export async function containerMain(args: string[], base = process.env): Promise<void> {
  const state = initializeContainer(base.BBTRADING_STATE_ROOT ?? "/state");
  const env = containerEnv(base, state, repo);
  const oauth = readClaudeToken(state);
  if (oauth) env.CLAUDE_CODE_OAUTH_TOKEN = oauth;
  const command = args[0] ?? "serve";
  if (command === "access") {
    const token = fs.readFileSync(path.join(state.config, "access.token"), "utf8").trim();
    console.log(`${base.BBTRADING_PUBLIC_URL || "http://localhost:45931"}/?access=${token}`);
    return;
  }
  if (command === "claude-token") {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of process.stdin) { size += chunk.length; if (size > 8192) throw new Error("token 输入过长"); chunks.push(Buffer.from(chunk)); }
    const token = Buffer.concat(chunks).toString("utf8").trim();
    if (!token || /[\r\n\0]/.test(token)) throw new Error("请通过标准输入提供单行 OAuth token");
    const file = path.join(state.agents, "claude", "oauth-token");
    // Explicit command replaces only this credential; never log it.
    const tmp = file + ".tmp";
    fs.writeFileSync(tmp, token + "\n", { mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, file);
    console.log("Claude 订阅 token 已保存；重启应用后生效。");
    return;
  }
  if (command === "agent") {
    const agent = args[1];
    if (!["codex", "claude", "codebuddy"].includes(agent ?? "") || args.length < 3) throw new Error("用法: agent <codex|claude|codebuddy> <CLI 参数>");
    const bin = findExecutable(agent!, env);
    if (!bin) throw new Error("未安装所选 CLI");
    const runEnv = localSubscriptionEnv(env, agent as LocalAgentId);
    const launch = executableInvocation(bin, args.slice(2), runEnv);
    const child = spawn(launch.file, launch.args, { env: runEnv, stdio: "inherit", shell: false });
    const code = await new Promise<number>((resolve, reject) => { child.once("error", reject); child.once("exit", code => resolve(code ?? 1)); });
    process.exitCode = code;
    return;
  }
  const apiToken = () => fs.readFileSync(path.join(state.data, "api.token"), "utf8").trim();
  if (command === "health") {
    const response = await fetch(`http://127.0.0.1:${API_PORT}/health`, { headers: { Authorization: `Bearer ${apiToken()}` }, signal: AbortSignal.timeout(2500) });
    if (!response.ok) throw new Error("API 尚未就绪");
    const web = await fetch("http://127.0.0.1:8080/", { signal: AbortSignal.timeout(2500) });
    if (web.status !== 401 && web.status !== 403) throw new Error("Web 入口状态异常");
    return;
  }
  if (command !== "serve") throw new Error("支持命令: serve / health / access / agent / claude-token");
  if (process.platform !== "linux" || process.arch !== "x64") throw new Error("容器入口仅支持 Linux x64");
  loadProductConfig(repo, { env });
  const dist = path.join(repo, "frontend/dist");
  if (!fs.existsSync(path.join(dist, "index.html"))) throw new Error("缺少前端构建产物");
  const web = createContainerWeb({ dist, apiPort: API_PORT, apiToken,
    accessToken: fs.readFileSync(path.join(state.config, "access.token"), "utf8").trim(),
    publicUrl: base.BBTRADING_PUBLIC_URL || undefined,
    trustedProxies: (base.BBTRADING_TRUSTED_PROXIES ?? "").split(",").map(x => x.trim()).filter(Boolean) });
  const child = spawn(process.execPath, ["backend/src/api.ts", "--host", "127.0.0.1", "--port", String(API_PORT)],
    { cwd: repo, env, stdio: "inherit", detached: true });
  let launchError: Error | null = null;
  let exited = false;
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    web.close();
    web.closeAllConnections();
    if (!exited && child.pid) {
      try { process.kill(-child.pid, "SIGTERM"); } catch { /* Already exited. */ }
      const hard = setTimeout(() => { if (!exited) try { process.kill(-child.pid!, "SIGKILL"); } catch { /* Already exited. */ } }, 5000);
      hard.unref();
    }
  };
  const signal = () => stop();
  process.once("SIGTERM", signal);
  process.once("SIGINT", signal);
  child.once("error", error => { launchError = error; stop(); });
  child.once("exit", code => { exited = true; if (!stopping) { process.exitCode = code || 1; stop(); } });
  web.on("error", () => { process.exitCode = 1; stop(); });
  try {
    await waitUntilReady({ failure: () => launchError ? "API 无法启动" : exited ? "API 提前退出" : stopping ? "启动已停止" : null,
      probe: async () => { try { return (await fetch(`http://127.0.0.1:${API_PORT}/health`, { headers: { Authorization: `Bearer ${apiToken()}` }, signal: AbortSignal.timeout(1000) })).ok; } catch { return false; } } });
    await new Promise<void>((resolve, reject) => { web.once("error", reject); web.listen(8080, "0.0.0.0", resolve); });
    console.log("[container] Web 已就绪 :8080；使用管理命令 access 查看私有访问链接。");
  } catch (error) { stop(); throw error; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  containerMain(process.argv.slice(2)).catch(() => { console.error("[container] 操作失败：请检查配置、目录权限、依赖及服务状态；不输出凭据或 CLI 原始错误。"); process.exitCode = 1; });
}
