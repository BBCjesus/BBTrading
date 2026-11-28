import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { normalizeMarketSymbol } from "../src/verticals/finance/lib/marketSymbol.ts";
import {
  BATCH_SEARCH_MAX, codeFallback, collectPicks, directCode, liveMatches, matchTag, offlineItems, parseBatch, parseSearch, planBatch,
  splitTokens, type BatchItem, type SymbolMatch,
} from "../src/verticals/finance/lib/symbolSearch.ts";

const src = (p: string) => readFileSync(new URL(`../src/verticals/finance/${p}`, import.meta.url), "utf8");

const M = (symbol: string, name: string, market: "CN" | "HK" | "US" = "CN", board = "沪A"): SymbolMatch =>
  ({ symbol, name, market, kind: "股票", board, pinyin: "" });
const item = (query: string, over: Partial<BatchItem> = {}): BatchItem =>
  ({ query, code: null, matches: [], pick: null, reason: "没找到", ...over });

test("parseSearch：只收规范代码和认得的市场，错误原样带出", () => {
  const r = parseSearch({ ok: true, result: { matches: [
    M("600519", "贵州茅台"), M("00700.HK", "腾讯控股", "HK", "港股"),
    { symbol: "700.HK", name: "写法不规范", market: "HK" },
    { symbol: "600000", name: "市场不认得", market: "JP" },
    "垃圾", null,
  ] } });
  assert.ok(r.ok);
  assert.deepEqual(r.matches.map((m) => m.symbol), ["600519", "00700.HK"]);
  assert.deepEqual(parseSearch({ ok: false, error: "名称搜索暂时不通（ConnectionError）" }), { ok: false, error: "名称搜索暂时不通（ConnectionError）" });
  assert.equal(parseSearch({ ok: true, result: {} }).ok, false);
  assert.equal(parseSearch(null).ok, false);
});

test("parseBatch：pick 不规范就当没选", () => {
  const r = parseBatch({ ok: true, result: { items: [
    { query: "茅台", code: null, matches: [M("600519", "贵州茅台")], pick: M("600519", "贵州茅台"), reason: "名称一致" },
    { query: "x", code: "X", matches: [], pick: { symbol: "x", name: "", market: "US" }, reason: "?" },
    7,
  ] } });
  assert.ok(r.ok);
  assert.equal(r.items.length, 2);
  assert.equal(r.items[0]!.pick?.symbol, "600519");
  assert.equal(r.items[1]!.pick, null);
  assert.equal(r.items[1]!.code, "X");
  assert.equal(parseBatch({ ok: false, error: "一次最多查 30 个名称" }).ok, false);
});

test("splitTokens：分隔符与旧的批量添加一致，并去重", () => {
  assert.deepEqual(splitTokens(" 600519，茅台、AAPL;腾讯；600519\n gzmt\t"), ["600519", "茅台", "AAPL", "腾讯", "gzmt"]);
  assert.deepEqual(splitTokens("   "), []);
});

test("directCode：数字 / 前后缀 / 带股份类别的直接认；纯字母、中文、北交所老代码要搜", () => {
  const cases: [string, string | null][] = [
    ["600519", "600519"], ["sh600519", "600519"], ["00700.HK", "00700.HK"], ["700", "00700.HK"], ["hk700", "00700.HK"],
    ["us:aapl", "AAPL"], ["usAAPL", "AAPL"], ["BRK.B", "BRK.B"], ["brk-b", "BRK.B"], ["920047", "920047"],
    ["AAPL", null], ["gzmt", null], ["茅台", null], ["腾讯控股", null],
    ["430047", null], ["bj430047", null], ["830799.BJ", null], ["872925", null],
    ["1234567", null],
  ];
  for (const [t, want] of cases) assert.equal(directCode(t), want, t);
});

test("代码规范化与 Python 的 normalize_code 同一张表", () => {
  // 直接读 Python 测试里的 NORMALIZE 表：哪边加了样例，另一边也要过
  const py = readFileSync(new URL("../../backtest/tests/test_symbol_search.py", import.meta.url), "utf8");
  const block = py.slice(py.indexOf("NORMALIZE = ["), py.indexOf("]\n", py.indexOf("NORMALIZE = [")));
  const rows = [...block.matchAll(/\("([^"]*)", (?:"([^"]*)"|None)\)/g)].map((m) => [m[1]!, m[2] ?? null] as const);
  assert.ok(rows.length >= 18, `只读到 ${rows.length} 条`);
  for (const [text, want] of rows) assert.equal(normalizeMarketSymbol(text), want, text);
});

test("planBatch：代码本地加、其余去搜、超出 30 个退回、太长的跳过", () => {
  const p = planBatch("600519 茅台 AAPL 600519 sh600519 430047 " + "很".repeat(31));
  assert.deepEqual(p.direct, ["600519"]);
  assert.deepEqual(p.search, ["茅台", "AAPL", "430047"]);
  assert.deepEqual(p.skipped, ["很".repeat(31)]);
  assert.deepEqual(p.rest, []);

  const many = Array.from({ length: BATCH_SEARCH_MAX + 3 }, (_, i) => `名${i}`);
  const q = planBatch(many.join(","));
  assert.equal(q.search.length, BATCH_SEARCH_MAX);
  assert.deepEqual(q.rest, many.slice(BATCH_SEARCH_MAX));
});

test("collectPicks：选中的并入、交代换号和原样使用、其余待点选", () => {
  const items = [
    item("茅台", { matches: [M("600519", "贵州茅台")], pick: M("600519", "贵州茅台"), reason: "名称一致" }),
    item("AAPL", { code: "AAPL", matches: [M("AAPL", "苹果", "US", "美股")], pick: M("AAPL", "苹果", "US", "美股"), reason: "代码一致" }),
    item("430047", { code: "430047", matches: [M("920047", "诺思兰德", "CN", "京A")], pick: M("920047", "诺思兰德", "CN", "京A"), reason: "代码已变更：430047 → 920047" }),
    item("BRK.B", { code: "BRK.B", pick: M("BRK.B", "", "US", ""), reason: "搜索里没有，按代码原样使用，请核对" }),
    item("中国平安", { matches: [M("601318", "中国平安"), M("02318.HK", "中国平安", "HK", "港股")], reason: "名称一致的有 2 个，请选一个" }),
    item("gzmt2", { code: "GZMT2", reason: "没找到" }),
  ];
  const r = collectPicks(["600519", "00700.HK"], items);
  assert.deepEqual(r.picks, ["600519", "00700.HK", "AAPL", "920047", "BRK.B"]);
  // 输入本身就是规范代码的（AAPL / BRK.B）不再重复列出
  assert.deepEqual(r.notes, ["茅台 → 贵州茅台 600519", "430047 → 诺思兰德 920047（代码已变更）"]);
  assert.deepEqual(r.pending.map((p) => p.query), ["中国平安", "gzmt2"]);
});

test("按代码加只在一个候选都没搜到时给，避免把拼音当美股代码", () => {
  assert.equal(codeFallback(item("zzzqqq", { code: "ZZZQQQ" })), "ZZZQQQ");
  assert.equal(codeFallback(item("ndsd", { code: "NDSD", matches: [M("300750", "宁德时代", "CN", "创业板")] })), null);
  assert.equal(codeFallback(item("茅台")), null);
  const off = offlineItems(["AAPL", "茅台", "430047"], "名称搜索不通");
  assert.deepEqual(off.map(codeFallback), ["AAPL", null, "430047"]);
  assert.ok(off.every((o) => o.reason === "名称搜索不通" && o.pick === null));
});

test("候选标签：A 股写板块、场内基金单列、港美股写市场", () => {
  assert.equal(matchTag(M("688981", "中芯国际", "CN", "科创板")), "科创板");
  assert.equal(matchTag(M("510300", "沪深300ETF", "CN", "基金")), "场内基金");
  assert.equal(matchTag(M("00700.HK", "腾讯控股", "HK", "港股")), "港股");
  assert.equal(matchTag(M("AAPL", "苹果", "US", "美股")), "美股");
});
