import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { withRenderer } from "./helpers/render.ts";
import { positionLedger, type PositionTrade } from "../src/verticals/finance/lib/positionLedger.ts";

test("旧选择开关不自动扩大投研 AI 附带资料或恢复其他个人上下文", async () => {
  await withRenderer(async renderer => {
    const { decisionAiContext, decisionAiContextSummary } = await renderer.load("/src/verticals/finance/lib/investmentAi.ts");
    const decision = { title: "保留卡", notes: { decision: "研究笔记" }, images: {},
      eventHorizon: { topic: "不发送的旧事件", branches: [] }, calendarEvents: [{ title: "不发送的旧日历" }] };
    const selection = { includeEventHorizon: true, includeReflection: true, includeDiscipline: true };
    const before = structuredClone(decision);
    const context = decisionAiContext(decision, selection, { reflection: "不发送的感悟", discipline: "不发送的纪律" });
    assert.match(context, /研究笔记/);
    assert.doesNotMatch(context, /不发送|事件视界|感悟|纪律|日历/);
    assert.doesNotMatch(decisionAiContextSummary(decision, selection), /事件视界|感悟|纪律/);
    assert.deepEqual(decision, before);
  });
});

test("明确勾选事件视界后携带所选分支和嵌套条目，预览与摘要不包含排除内容", async () => {
  await withRenderer(async renderer => {
    const { decisionAiContext, decisionAiContextSummary } = await renderer.load("/src/verticals/finance/lib/investmentAi.ts");
    const decision = { title: "虚构卡", notes: { decision: "研究笔记" }, images: {},
      eventHorizon: { topic: "虚构主题", detail: "主题说明", branches: [
        { id: "yes", name: "保留分支", detail: "分支说明", entries: [{ id: "parent", title: "父条目", detail: "原文", date: "2026-12-30", source: "虚构来源", url: "https://example.com", children: [{ id: "child", title: "子条目", detail: "嵌套资料" }] }] },
        { id: "no", name: "排除分支", entries: [{ id: "hidden", title: "不发送的节点", detail: "排除资料" }] },
      ] }, calendarEvents: [{ title: "不发送的日历" }] };
    const selection = { includeEventHorizon: true, eventHorizonContextVersion: 1, excludedEventBranches: ["no"], includeReflection: true, includeDiscipline: true };
    const before = structuredClone(decision);
    const context = decisionAiContext(decision, selection);
    for (const value of ["虚构主题", "主题说明", "保留分支", "分支说明", "父条目", "子条目", "嵌套资料", "2026-12-30", "https://example.com"]) assert.ok(context.includes(value));
    assert.doesNotMatch(context, /排除分支|不发送|排除资料|感悟|纪律/);
    assert.match(decisionAiContextSummary(decision, selection), /事件视界（1 个分支）/);
    assert.doesNotMatch(decisionAiContext(decision, { ...selection, includeEventHorizon: false }), /虚构主题|父条目|嵌套资料/);
    assert.doesNotMatch(decisionAiContext(decision), /虚构主题|父条目|嵌套资料/);
    assert.deepEqual(decision, before);
  });
});

test("事件视界上下文沿用长度和图片限制，旧开关未确认时仍关闭", async () => {
  await withRenderer(async renderer => {
    const { decisionAiContext, eventHorizonContextEnabled } = await renderer.load("/src/verticals/finance/lib/investmentAi.ts");
    assert.equal(eventHorizonContextEnabled({ includeEventHorizon: true }), false);
    assert.equal(eventHorizonContextEnabled({ includeEventHorizon: true, eventHorizonContextVersion: 1 }), true);
    const decision = { title: "虚构卡", notes: { decision: "" }, images: { secret: "SYNTHETIC-IMAGE-DATA" },
      eventHorizon: { topic: "虚构主题", detail: "说明".repeat(12000), branches: [] } };
    const context = decisionAiContext(decision, { includeEventHorizon: true, eventHorizonContextVersion: 1 });
    assert.ok(context.length < 40000);assert.match(context, /内容过长/);assert.doesNotMatch(context, /SYNTHETIC-IMAGE-DATA/);
  });
});

test("旧卡读取、编辑并保存保留隐藏字段、旧笔记、图片和不兼容流水原文", async () => {
  await withRenderer(async renderer => {
    const { listDecisions, saveDecision } = await renderer.load("/src/verticals/finance/lib/decisionWorkspace.ts");
    let stored = { id: "legacy", title: "旧卡", createdAt: 1, notes: { decision: "研究", market: "旧行情图片 attachment:old", news: "旧资讯" },
      images: { old: "data:image/png;base64,AA==" }, positionPlans: [{ oldField: "原文" }],
      positionTrades: [{ oldFormat: "不兼容流水" }], positionMarket: { symbol: "OLD" },
      eventHorizon: { topic: "旧主题", branches: [] }, calendarEvents: [{ title: "旧事件" }], unknownLegacy: "额外字段" };
    const original = structuredClone(stored);
    // 模拟事务时序和结构化克隆，不替换被测读取/保存逻辑。
    const db = { transaction: () => {
      const tx: any = { objectStore: () => ({
        getAll: () => {
          const request: any = {};
          queueMicrotask(() => { request.result = [structuredClone(stored)]; request.onsuccess(); });
          return request;
        },
        put: (value: typeof stored) => { stored = structuredClone(value); },
      }) };
      // saveDecision 只有 put，没有 getAll；稍后结束事务。
      setTimeout(() => { if (tx.oncomplete) tx.oncomplete(); }, 0);
      return tx;
    } };
    const [loaded] = await listDecisions(db);
    assert.deepEqual(loaded.notes, original.notes);
    assert.deepEqual(loaded.images, original.images);
    assert.deepEqual(loaded.eventHorizon, original.eventHorizon);
    assert.deepEqual(loaded.calendarEvents, original.calendarEvents);
    assert.deepEqual(loaded.positionPlans, original.positionPlans);
    assert.equal(loaded.unknownLegacy, original.unknownLegacy);
    assert.equal(loaded.positionTrades, undefined, "不把旧格式流水当新版参与金额计算");
    assert.deepEqual(loaded.legacyPositionLedger.positionTrades, original.positionTrades);
    await saveDecision(db, { ...loaded, title: "编辑后的卡" });
    const [again] = await listDecisions(db);
    assert.equal(again.title, "编辑后的卡");
    assert.deepEqual(again.legacyPositionLedger, loaded.legacyPositionLedger);
    assert.deepEqual(again.eventHorizon, original.eventHorizon);
  });
});

test("业务导出实际捕获旧内容并过滤凭据；旧备份兼容与失败回滚分别处理", async () => {
  const legacyKey = "bb-investment-workspace:reflection-discipline:v1";
  const local: Record<string, any> = { [legacyKey]: "旧感悟纪律", "investment-llm": "synthetic-private-key" };
  for (const [key, value] of Object.entries({ getItem: (key: string) => local[key] ?? null,
    setItem: (key: string, value: string) => { local[key] = value; }, removeItem: (key: string) => { delete local[key]; } })) {
    Object.defineProperty(local, key, { value, enumerable: false });
  }
  const oldCard = { id: "legacy", title: "旧卡", createdAt: 1, notes: { decision: "旧笔记" }, images: {}, eventHorizon: { topic: "旧主题" }, calendarEvents: [{ title: "旧日历" }] };
  const sandbox: any = { crypto, Date, setTimeout, clearTimeout, setInterval: () => {}, queueMicrotask,
    document: { currentScript: { dataset: { app: "bbtrading", endpoint: "/api/browser-backup" } }, addEventListener: () => {} },
    window: { addEventListener: () => {} }, location: { origin: "http://127.0.0.1:25931" }, localStorage: local,
    sessionStorage: { getItem: () => "22222222-2222-4222-8222-222222222222", setItem: () => {} },
    indexedDB: { open: () => {
      const request: any = {};
      queueMicrotask(() => {
        request.result = { objectStoreNames: { contains: () => true }, close: () => {}, transaction: () => {
          const tx: any = { objectStore: () => ({ getAll: () => {
            const read = { result: [structuredClone(oldCard)] }; queueMicrotask(() => tx.oncomplete()); return read;
          } }) }; return tx;
        } }; request.onsuccess();
      }); return request;
    } },
  };
  const source = readFileSync(new URL("../public/browser-backup.js", import.meta.url), "utf8");
  // 公开闭包函数供测试调用，取消启动时的自动网络请求；执行的仍是发行脚本。
  vm.runInNewContext(source.replace(/  flush\(\);\s*\}\)\(\);\s*$/, "  globalThis.backupTest = { capture, validate, replaceStorage };\n})();"), sandbox);
  const { capture, validate, replaceStorage } = sandbox.backupTest;
  const exported = JSON.parse(JSON.stringify(await capture()));
  assert.deepEqual(exported.indexedDB.decisions, [oldCard]);
  assert.equal(exported.localStorage[legacyKey], "旧感悟纪律");
  assert.equal(exported.localStorage["investment-llm"], undefined);
  validate(exported);
  replaceStorage(local, {}, false, true);
  assert.equal(local[legacyKey], "旧感悟纪律", "导入更早备份不擦除缺失的旧业务键");
  replaceStorage(local, {}, false);
  assert.equal(local[legacyKey], undefined, "失败回滚仍完整还原先前缺少该键的状态");
  assert.equal(local["investment-llm"], "synthetic-private-key");
});

test("保留的新版多空流水计算正确，超额减仓仍拒绝", () => {
  const long: PositionTrade = { id: "long", kind: "initial", bucket: "core", side: "long", action: "+", price: 10, quantity: 100, rationale: "虚构" };
  const short: PositionTrade = { ...long, id: "short", side: "short", bucket: "tactical", price: 20, quantity: 10 };
  assert.match(positionLedger([{ ...long, price: 0 }]).error, /成交价/);
  assert.match(positionLedger([long, { ...long, id: "oversell", kind: "profit", action: "-", quantity: 101 }]).error, /超过/);
  const result = positionLedger([long, short, { ...long, id: "sell", kind: "profit", action: "-", price: 12, quantity: 40 },
    { ...short, id: "cover", kind: "close", price: 18 }]);
  assert.equal(result.error, "");
  assert.equal(result.realized, 100);
  assert.equal(result.positions.find(p => p.bucket === "core" && p.side === "long")?.quantity, 60);
  assert.equal(result.positions.find(p => p.bucket === "tactical" && p.side === "short")?.quantity, 0);
});
