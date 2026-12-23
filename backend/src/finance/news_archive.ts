import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { newsData, newsWatch } from "./news_hub.ts";

type Context = { dataRoot: string; repoRoot: string };
type Item = Record<string, unknown>;
type Archive = { items: Item[]; lastSynced: number };
const day = 86_400_000;
const interval = 10 * 60_000;
const folder = (ctx: Context) => path.join(ctx.dataRoot, "news-archive");
const validSymbol = (symbol: string) => /^\d{6}$/.test(symbol);

function read(ctx: Context, key: string): Archive {
  try { return JSON.parse(fs.readFileSync(path.join(folder(ctx), key + ".json"), "utf8")) as Archive; }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return { items: [], lastSynced: 0 };
  }
}

function save(ctx: Context, key: string, archive: Archive) {
  fs.mkdirSync(folder(ctx), { recursive: true });
  const destination = path.join(folder(ctx), key + ".json");
  const temporary = destination + "." + randomUUID() + ".tmp";
  try {
    fs.writeFileSync(temporary, JSON.stringify(archive), { flag: "wx", mode: 0o600 });
    fs.renameSync(temporary, destination);
  } finally { fs.rmSync(temporary, { force: true }); }
}

function calendarWeeks(now: number) {
  const local = new Date(now + 8 * 3_600_000);
  const monday = Math.floor(local.getTime() / day) * day - ((local.getUTCDay() + 6) % 7) * day;
  return [0, 1, -1, -2, -3, -4].map(week => ({
    date: new Date(monday + week * 7 * day).toISOString().slice(0, 10),
    refreshAfter: week >= -1 ? interval : day,
  }));
}

export function readNewsArchive(ctx: Context, mode: string, symbol = ""): Archive | null {
  if (mode === "watch" && validSymbol(symbol)) return read(ctx, "watch-" + symbol);
  if (mode !== "calendar") return null;
  const weeks = calendarWeeks(Date.now()).map(week => read(ctx, "calendar-" + week.date));
  return { items: weeks.flatMap(week => week.items), lastSynced: Math.max(...weeks.map(week => week.lastSynced)) };
}

const activeArchives = new Set<string>();
export const newsArchiveBusy = (ctx: Context) => activeArchives.has(ctx.dataRoot);

export function startNewsArchive(ctx: Context, loadNews = newsData, canWrite = () => true) {
  let busy = false;
  let stopped = false;
  async function sync(key: string, query: Record<string, string>, now: number, refreshAfter: number) {
    try {
      const archive = read(ctx, key);
      if (now - archive.lastSynced < refreshAfter) return;
      const result = await loadNews(ctx.repoRoot, query, { archive: true });
      if (stopped || !canWrite() || !result.sources.some(source => source.ok)) return;
      const incoming = result.items.filter(item => typeof item.id === "string" && typeof item.time === "string");
      const items = query.mode === "watch"
        ? [...new Map([...archive.items, ...incoming].map(item => [item.url || item.id, item])).values()]
          .sort((a, b) => String(b.time).localeCompare(String(a.time))).slice(0, 200)
        : incoming.filter(item => item.important === true);
      save(ctx, key, { items, lastSynced: Date.now() });
    } catch (error) {
      console.error("[news-archive]", key, error instanceof Error ? error.message : "sync failed");
    }
  }
  async function tick() {
    if (busy || stopped || !canWrite()) return;
    busy = true;
    activeArchives.add(ctx.dataRoot);
    try {
      const now = Date.now();
      const calendar = async () => {
        for (const week of calendarWeeks(now)) {
          if (stopped) break;
          await sync("calendar-" + week.date, { mode: "calendar", date: week.date }, now, week.refreshAfter);
        }
      };
      const announcements = async () => {
        for (const item of newsWatch(ctx.dataRoot)) {
          if (stopped) break;
          if (item.kind !== "stock" || !validSymbol(item.symbol)) continue;
          await sync("watch-" + item.symbol, { mode: "watch", symbol: item.symbol, category: "announcements" }, now, interval);
        }
      };
      await Promise.allSettled([calendar(), announcements()]);
    } finally { busy = false; activeArchives.delete(ctx.dataRoot); }
  }
  void tick();
  const timer = setInterval(() => { void tick(); }, 60_000);
  timer.unref();
  return () => { stopped = true; clearInterval(timer); };
}
