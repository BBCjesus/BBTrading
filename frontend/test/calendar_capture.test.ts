import assert from "node:assert/strict";
import test from "node:test";
import { listCaptureTargets, newDecision, withCapturedExcerpt } from "../src/verticals/finance/lib/decisionWorkspace.ts";

const excerpt = { id: "excerpt", title: "就业数据", detail: "12月4日 21:30 就业数据 最高", source: "日历关注摘录", url: "" };
const decision = () => ({ ...newDecision(1, "fixture"), calendarEvents: [], eventHorizon: {
  topic: "宏观", branches: [{ id: "branch", name: "数据", entries: [{ id: "parent", title: "美国", detail: "" }] }],
} });

test("拒绝已失效的主题、分支和父条目，不修改原卡片", () => {
  const before = decision();
  assert.throws(() => withCapturedExcerpt({ ...before, eventHorizon: undefined }, "", "", excerpt));
  assert.throws(() => withCapturedExcerpt(before, "missing", "", excerpt));
  assert.throws(() => withCapturedExcerpt(before, "branch", "missing", excerpt));
  assert.throws(() => withCapturedExcerpt({ ...before, completedAt: 0 }, "branch", "", excerpt));
  assert.equal(before.eventHorizon.branches[0].entries.length, 1);
});

test("右键添加只列进行中且已有主题的决策，保存前再次拒绝已完成目标", async t => {
  const rows = [decision(), { ...decision(), id: "done", completedAt: 0 },
    { ...decision(), id: "blank", eventHorizon: { topic: "  ", branches: [] } }];
  let closed = false;
  const previous = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
  t.after(() => { if (previous) Object.defineProperty(globalThis, "indexedDB", previous); else Reflect.deleteProperty(globalThis, "indexedDB"); });
  Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: { open: () => {
    const request: any = {};
    queueMicrotask(() => {
      request.result = { close: () => { closed = true; }, transaction: () => ({ objectStore: () => ({ getAll: () => {
        const read: any = {};
        queueMicrotask(() => { read.result = structuredClone(rows); read.onsuccess(); });
        return read;
      } }) }) };
      request.onsuccess();
    });
    return request;
  } } });
  assert.deepEqual((await listCaptureTargets()).map(target => target.id), ["fixture"]);
  assert.equal(closed, true);
  assert.throws(() => withCapturedExcerpt({ ...rows[0]!, completedAt: 1 }, "branch", "", excerpt));
});

test("日历摘录支持待整理、分支和条目下添加，并保留日历及后续编辑", () => {
  const before = decision();
  const inbox = withCapturedExcerpt(before, "", "", excerpt);
  assert.deepEqual(inbox.eventHorizon?.branches.at(-1)?.entries, [excerpt]);
  assert.equal(inbox.eventHorizon?.branches.at(-1)?.name, "待整理");
  assert.equal(inbox.calendarEvents, before.calendarEvents);
  const branch = withCapturedExcerpt(before, "branch", "", excerpt);
  assert.deepEqual(branch.eventHorizon?.branches[0].entries.at(-1), excerpt);
  const nested = withCapturedExcerpt(before, "branch", "parent", excerpt);
  const edited = { ...nested, notes: { decision: "继续编辑" } };
  assert.deepEqual(edited.eventHorizon?.branches[0].entries[0].children, [excerpt]);
  assert.equal(before.eventHorizon.branches[0].entries.length, 1);
});
