import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import type { LocalAgentId } from "./local_agent_runtime.ts";

export interface ContainerState { root: string; data: string; config: string; agents: string }

function privateDirectory(dir: string, writable = true): void {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (fs.lstatSync(dir).isSymbolicLink() || !fs.statSync(dir).isDirectory()) throw new Error("实例目录必须是实际目录");
  fs.accessSync(dir, fs.constants.R_OK | (writable ? fs.constants.W_OK : 0));
}

function createPrivate(file: string, value: string): void {
  try { fs.writeFileSync(file, value, { flag: "wx", mode: 0o600 }); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
  if (!fs.lstatSync(file).isFile()) throw new Error("实例配置必须是普通文件");
}

/** Only new files are initialized; malformed existing state is never replaced. */
export function initializeContainer(root: string): ContainerState {
  if (!path.isAbsolute(root)) throw new Error("BBTRADING_STATE_ROOT 必须是绝对路径");
  const state = { root, data: path.join(root, "data"), config: path.join(root, "config"), agents: path.join(root, "agents") };
  privateDirectory(root, false);
  for (const dir of [state.data, state.config, state.agents]) privateDirectory(dir);
  for (const agent of ["codex", "claude", "codebuddy"]) privateDirectory(path.join(state.agents, agent));
  const config = path.join(state.config, "config.json");
  const existing = fs.existsSync(config);
  if (!fs.existsSync(config) && (fs.readdirSync(state.data).length > 0 || fs.readdirSync(state.agents).some(name => fs.readdirSync(path.join(state.agents, name)).length > 0))) {
    throw new Error("已有业务或登录数据但缺少实例配置，拒绝重新初始化");
  }
  createPrivate(config, '{"provider":{"profile":null}}\n');
  JSON.parse(fs.readFileSync(config, "utf8"));
  const token = path.join(state.config, "access.token");
  if (existing && !fs.existsSync(token)) throw new Error("已有实例缺少访问口令，拒绝自动生成替代口令");
  createPrivate(token, randomBytes(32).toString("base64url") + "\n");
  if (!/^[A-Za-z0-9_-]{32,256}$/.test(fs.readFileSync(token, "utf8").trim())) throw new Error("访问口令文件无效，请部署者检查，拒绝自动覆盖");
  return state;
}

/** Login helper and API children must share these exact paths, without host credentials. */
export function containerAgentEnv(base: NodeJS.ProcessEnv, state: ContainerState, agent?: LocalAgentId): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base, CODEX_HOME: path.join(state.agents, "codex"), CLAUDE_CONFIG_DIR: path.join(state.agents, "claude"),
    HOME: path.join(state.agents, "codebuddy"), XDG_CONFIG_HOME: path.join(state.agents, "codebuddy", ".config"),
    XDG_CACHE_HOME: path.join(state.agents, "codebuddy", ".cache") };
  // All agents use explicit Codex/Claude config roots; CodeBuddy needs its persistent HOME.
  if (agent && !["codex", "claude", "codebuddy"].includes(agent)) throw new Error("不支持的订阅来源");
  return env;
}

export function containerEnv(base: NodeJS.ProcessEnv, state: ContainerState, repo: string): NodeJS.ProcessEnv {
  const env = containerAgentEnv(base, state);
  for (const key of ["BBTRADING_ACCESS_TOKEN", "BBTRADING_API_TOKEN", "BBTRADING_PROVIDER", "BBTRADING_PUBLIC_URL", "BBTRADING_LAN"]) delete env[key];
  return { ...env, BBTRADING_INSTANCE_ROOT: state.root, BBTRADING_REPO_ROOT: repo,
    BBTRADING_DATA_ROOT: state.data, BBTRADING_USER_CONFIG: path.join(state.config, "config.json"),
    BBTRADING_BROWSER_BACKUP_ROOT: path.join(state.data, "browser-backups"),
    BBTRADING_PYTHON: "/opt/python/bin/python3", BBTRADING_NODE: process.execPath,
    BBTRADING_REMOTE: "1", BBTRADING_SELF_HOSTED: "1", BBTRADING_SCHEDULER: "off", BBTRADING_PERSONAL_ACCOUNTS: "0",
    PYTHONDONTWRITEBYTECODE: "1", PYTHONIOENCODING: "utf-8" };
}

export function readClaudeToken(state: ContainerState): string | null {
  const file = path.join(state.agents, "claude", "oauth-token");
  try {
    if (!fs.lstatSync(file).isFile()) throw new Error("Claude OAuth token 必须是普通文件");
    const token = fs.readFileSync(file, "utf8").trim();
    if (!token || /[\r\n\0]/.test(token)) throw new Error("Claude OAuth token 文件无效");
    return token;
  } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
}
