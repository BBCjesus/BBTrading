import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createAccessGate } from "../../frontend/remote-access.ts";
import { normalizePublicUrl } from "./access_token.ts";

export interface ContainerWebOptions {
  dist: string;
  accessToken: string;
  apiToken: () => string;
  apiPort: number;
  publicUrl?: string;
  trustedProxies?: string[];
}
const mime: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2" };
const hop = new Set(["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailer", "transfer-encoding", "upgrade"]);
const ip = (value: string) => value.replace(/^::ffff:/, "");
const reject = (res: http.ServerResponse, code: number) => { res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify({ error: code === 403 ? "forbidden_origin" : "unavailable" })); };

/** Validate external origin before replacing it for the loopback-only API. Never trust arbitrary forwarded headers. */
export function createContainerWeb(options: ContainerWebOptions): http.Server {
  const publicUrl = options.publicUrl ? normalizePublicUrl(options.publicUrl) : null;
  const dist = fs.realpathSync(options.dist);
  const gate = createAccessGate(options.accessToken, { publicUrl });
  return http.createServer((req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    const remote = ip(req.socket.remoteAddress ?? "");
    const trusted = (options.trustedProxies ?? []).map(ip).includes(remote);
    // Host must be preserved by proxies. PUBLIC_URL fixes the complete browser origin including HTTPS.
    const host = req.headers.host ?? "";
    if (!/^[a-zA-Z0-9.\-\[\]:]+$/.test(host)) return reject(res, 403);
    const own = publicUrl ?? `http://${host}`;
    if (publicUrl && host.toLowerCase() !== new URL(publicUrl).host.toLowerCase()) return reject(res, 403);
    if (publicUrl?.startsWith("https:") && !trusted) return reject(res, 403);
    if (req.headers.origin !== undefined && req.headers.origin !== own) return reject(res, 403);
    const site = req.headers["sec-fetch-site"];
    const api = (req.url ?? "").split("?")[0] === "/api" || (req.url ?? "").startsWith("/api/");
    const navigation = !api && (req.method === "GET" || req.method === "HEAD") && req.headers["sec-fetch-mode"] === "navigate" && req.headers["sec-fetch-dest"] === "document";
    if (site && site !== "same-origin" && site !== "none" && !navigation) return reject(res, 403);
    for (const key of Object.keys(req.headers)) if (key === "forwarded" || key.startsWith("x-forwarded-")) delete req.headers[key];
    gate(req, res, () => {
      if (api) {
        const headers = { ...req.headers };
        for (const key of (String(headers.connection ?? "").toLowerCase().split(",").map(x => x.trim()))) delete headers[key];
        for (const key of hop) delete headers[key];
        delete headers.cookie;
        headers.host = `127.0.0.1:${options.apiPort}`;
        headers.origin = "http://127.0.0.1";
        try { headers.authorization = `Bearer ${options.apiToken()}`; } catch { return reject(res, 502); }
        const target = (req.url ?? "/api").slice(4);
        const upstream = http.request({ host: "127.0.0.1", port: options.apiPort, path: target.startsWith("/") ? target : "/" + target, method: req.method, headers }, response => {
          const outgoing = { ...response.headers };
          for (const key of hop) delete outgoing[key];
          delete outgoing["set-cookie"];
          delete outgoing.location; // API's internal login/viewer redirects must not become browser redirects.
          res.writeHead(response.statusCode ?? 502, { ...outgoing, "Cache-Control": "no-store" });
          response.on("error", () => res.destroy());
          response.pipe(res);
        });
        upstream.setTimeout(35 * 60_000, () => upstream.destroy());
        upstream.on("error", () => { if (!res.headersSent) reject(res, 502); else res.destroy(); });
        req.on("aborted", () => upstream.destroy());
        res.on("close", () => { if (!res.writableFinished) upstream.destroy(); });
        req.pipe(upstream);
        return;
      }
      if (req.method !== "GET" && req.method !== "HEAD") return reject(res, 405);
      let name: string;
      try { name = decodeURIComponent((req.url ?? "/").split("?")[0]!); } catch { return reject(res, 400); }
      if (name.includes("\0") || name.includes("\\") || name.split("/").some(p => p === ".." || p.startsWith("."))) return reject(res, 404);
      let file = path.resolve(dist, "." + name);
      if (file !== dist && !file.startsWith(dist + path.sep)) return reject(res, 404);
      try {
        if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
          if (path.extname(name) || name.startsWith("/assets/")) return reject(res, 404);
          file = path.join(dist, "index.html");
        }
        if (!fs.realpathSync(file).startsWith(dist + path.sep)) return reject(res, 404);
        const stat = fs.statSync(file);
        res.writeHead(200, { "Content-Type": mime[path.extname(file)] ?? "application/octet-stream", "Content-Length": stat.size, "Cache-Control": path.basename(file) === "index.html" ? "no-store" : "public, max-age=3600" });
        if (req.method === "HEAD") return res.end();
        fs.createReadStream(file).on("error", () => res.destroy()).pipe(res);
      } catch { reject(res, 404); }
    });
  });
}
