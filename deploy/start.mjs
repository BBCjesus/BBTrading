import fs from "node:fs";
import { spawn } from "node:child_process";
import { isValidAccessToken } from "../backend/src/access_token.ts";

for (const name of ["BBTRADING_INSTANCE_ROOT", "BBTRADING_DATA_ROOT", "BBTRADING_USER_CONFIG", "BBTRADING_BROWSER_BACKUP_ROOT", "BBTRADING_PYTHON", "BBTRADING_TLS_CERT_FILE", "BBTRADING_TLS_KEY_FILE"]) {
  if (!process.env[name] || !fs.existsSync(process.env[name])) throw new Error(`Missing provisioned path: ${name}`);
}
const token = fs.readFileSync(`${process.env.BBTRADING_INSTANCE_ROOT}/config/access.token`, "utf8").trim();
if (!isValidAccessToken(token)) throw new Error("Invalid provisioned access token");
const children = [];
let stopping = false;
let exitCode = 0;
function stop(code) {
  if (stopping) return;
  stopping = true;
  exitCode = code;
  for (const child of children) child.kill("SIGTERM");
  const deadline = setTimeout(() => { for (const child of children) child.kill("SIGKILL"); }, 20_000);
  deadline.unref();
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stop(0));
for (const [cwd, args] of [["/app", ["backend/src/api.ts", "--port", process.env.BBTRADING_API_PORT, "--host", "127.0.0.1"]], ["/app/frontend", ["node_modules/vite/bin/vite.js", "preview", "--configLoader", "runner"]]]) {
  const child = spawn(process.execPath, args, { cwd, env: { ...process.env, BBTRADING_ACCESS_TOKEN: token }, stdio: "inherit" });
  children.push(child);
  child.on("error", () => stop(1));
  child.on("close", () => {
    if (!stopping) stop(1);
    if (children.every(item => item.exitCode !== null || item.signalCode !== null)) process.exit(exitCode);
  });
}
