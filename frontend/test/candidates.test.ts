import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { backend } from "../src/verticals/finance/lib/backend.ts";
import {
  STATE_META, VERDICT_TABS, candidateQuery, defaultForm, formError, parseStoredForm, rowsOfTab, type CandidateForm, type CandidateRow,
} from "../src/verticals/finance/lib/candidates.ts";

const read = (p: string) => readFileSync(new URL(`../src/verticals/finance/${p}`, import.meta.url), "utf8");
const form = (patch: Partial<CandidateForm> = {}, ranges: Partial<CandidateForm["ranges"]> = {}): CandidateForm => {
  const f = defaultForm();
  return { ...f, excludeSt: false, ...patch, ranges: { ...f.ranges, ...ranges } };
};

test("查询串:空的不带,两头可只填一头,前后空格去掉", () => {
  assert.equal(candidateQuery(form({ universe: "hs300" }, { pe_ttm: { min: " 0 ", max: "15" }, pb: { min: "", max: "1.5" } })),
    "universe=hs300&pe_ttm_min=0&pe_ttm_max=15&pb_max=1.5");
  assert.equal(candidateQuery(form({ excludeSt: true, excludeHalted: true }), true), "universe=watch&exclude_st=1&exclude_halted=1&refresh=1");
});

test("提交前核对:至少一个条件、数字合法、下限不大于上限", () => {
  assert.equal(formError(form()), "至少设一个条件");
  assert.equal(formError(form({ excludeSt: true })), "");
  assert.equal(formError(form({}, { amount: { min: "1", max: "" } })), "");
  assert.equal(formError(form({}, { pb: { min: "2", max: "2" } })), "");
  assert.equal(formError(form({}, { pb: { min: "abc", max: "" } })), "市净率下限不是合法数字");
  assert.equal(formError(form({}, { pb: { min: "", max: "1e10" } })), "市净率上限不是合法数字");
  assert.equal(formError(form({}, { pe_ttm: { min: "20", max: "10" } })), "市盈率(TTM)的下限大于上限");
  assert.equal(formError(form({}, { pe_ttm: { min: "-5", max: "" } })), "");
});

test("本机记住的条件:坏数据退回默认,不认识的范围不用", () => {
  assert.deepEqual(parseStoredForm(null), defaultForm());
  assert.deepEqual(parseStoredForm("{bad"), defaultForm());
  assert.deepEqual(parseStoredForm(JSON.stringify({ universe: "nope", ranges: { pb: { min: 1, max: "2" } }, excludeSt: "yes" })),
    { ...defaultForm(), ranges: { ...defaultForm().ranges, pb: { min: "", max: "2" } } });
  const saved = form({ universe: "zz500", excludeHalted: true }, { turnover: { min: "1", max: "" } });
  assert.deepEqual(parseStoredForm(JSON.stringify(saved)), saved);
});

test("分组:先满足、再缺数据、最后不满足;状态不用红绿", () => {
  assert.deepEqual(VERDICT_TABS.map((t) => t.key), ["met", "missing", "unmet"]);
  const r = (symbol: string, verdict: CandidateRow["verdict"]): CandidateRow => ({ symbol, name: "", verdict, checks: [] });
  assert.deepEqual(rowsOfTab([r("1", "met"), r("2", "unmet"), r("3", "met")], "met").map((x) => x.symbol), ["1", "3"]);
  for (const m of Object.values(STATE_META)) assert.doesNotMatch(m.tone, /red-|green-|emerald-|rose-|destructive|success/);
});

test("前端调用:GET /view/candidates,查询串原样带上", async () => {
  const prev = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = (async (input, init) => {
    assert.equal(init?.method ?? "GET", "GET");
    urls.push(String(input));
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  try {
    await backend.candidates("universe=hs300&pb_max=1");
  } finally { globalThis.fetch = prev; }
  assert.deepEqual(urls, ["/api/view/candidates?universe=hs300&pb_max=1"]);
});
