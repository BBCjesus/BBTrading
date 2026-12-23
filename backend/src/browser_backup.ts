import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { atomicWrite } from "./fsutil.ts";
import { safePath, type ServiceContext } from "./service.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const KEYS = /^(bb-investment-workspace:reflection-discipline:v1|vr-ai-threads|vr-ai-chat:.+|vr-ai-epoch:.+|vr-ai-console-h|bb-news-ai-search-tabs:v1|bb-news-ai-search-active|vr\.portfolio\.cost_method|vr-holdings-order|vr-privacy|vr\.portfolio\.xray\.thresholds|bb-global-market-config:v1|bb-news-saved-v1|bb-market-enhancement:v1|bb-watch-color-mode|bbtrading-account-(?:flow-)?columns-v1:(?:binance|a-shares)|bb-chart-ma|bb-investment-workspace:active-decision|vr-theme|vra-theme|bb-market-collapsed-(?:A股|亚太|美股|商品宏观|币安合约|其他|A股\/港股|海外)|vr-radar-title-translations-v1)$/;
function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
export function validateBrowserBackup(value: unknown): Record<string, unknown> {
  if (!record(value) || value.format !== "legion-browser-backup" || value.version !== 1 || value.app !== "bbtrading" || value.account !== "") throw new Error("invalid browser backup format");
  for (const key of ["profile", "tab"]) if (typeof value[key] !== "string" || !UUID.test(value[key])) throw new Error("invalid browser identity");
  if (typeof value.origin !== "string" || value.origin.length > 256 || typeof value.capturedAt !== "string" || !Number.isFinite(Date.parse(value.capturedAt))) throw new Error("invalid browser timestamp/origin");
  for (const name of ["localStorage", "sessionStorage"]) {
    const storage = value[name];
    if (!record(storage) || Object.entries(storage).some(([k, v]) => name === "sessionStorage" || !KEYS.test(k) || typeof v !== "string")) throw new Error("unsupported browser keys");
  }
  if (!record(value.indexedDB) || !Array.isArray(value.indexedDB.decisions) || typeof value.indexedDB.present !== "boolean") throw new Error("invalid decision database");
  const ids = new Set<string>();
  for (const decision of value.indexedDB.decisions) {
    if (!record(decision) || typeof decision.id !== "string" || !decision.id || ids.has(decision.id) ||
        typeof decision.title !== "string" || typeof decision.createdAt !== "number" || !Number.isFinite(decision.createdAt) ||
        !record(decision.notes) || !record(decision.images) || Object.values(decision.images).some(v => typeof v !== "string")) throw new Error("invalid or duplicate decision");
    ids.add(decision.id);
  }
  if (!value.indexedDB.present && ids.size) throw new Error("inconsistent decision database");
  return value;
}
export function writeBrowserBackup(ctx: Pick<ServiceContext, "dataRoot">, body: Record<string, unknown>) {
  const snapshot = validateBrowserBackup(body.snapshot);
  const reason = body.reason ?? "automatic";
  if (!["automatic", "manual", "pre-restore"].includes(String(reason))) throw new Error("invalid backup reason");
  const root = process.env.BBTRADING_BROWSER_BACKUP_ROOT;
  const storage = root ? { dataRoot: path.resolve(root) } : { dataRoot: path.join(ctx.dataRoot, "browser-backups") };
  const directory = safePath(storage, String(snapshot.profile));
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const suffix = reason === "pre-restore" ? `-${crypto.randomUUID()}` : "";
  const target = safePath(storage, String(snapshot.profile), `${snapshot.tab}${suffix}.json`);
  const receivedAt = new Date().toISOString();
  const payload = JSON.stringify({ receivedAt, reason, snapshot }) + "\n";
  atomicWrite(target, payload);
  return { ok: true, receivedAt, sha256: crypto.createHash("sha256").update(payload).digest("hex") };
}
