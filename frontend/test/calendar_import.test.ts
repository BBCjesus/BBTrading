import assert from "node:assert/strict";
import test from "node:test";
import { mergeCalendarEvents, parseCalendarAnswer } from "../src/verticals/finance/lib/calendarImport.ts";
import { withRenderer } from "./helpers/render.ts";

const event = { date: "2026-12-01", time: "21:30", title: "就业数据", priority: "high" as const, notes: "来源：[官方](https://example.com) ==关注=={blue}" };
const answer = (rows: unknown) => "说明\n```calendar-json\n" + JSON.stringify(rows) + "\n```";

test("拒绝错误日期、时间、等级和损坏的 JSON，不部分写入", () => {
  for (const change of [{ date: "2026-02-30" }, { date: "12月1日" }, { time: "25:00" }, { priority: "unknown" }, { title: " " }, { notes: 1 }]) {
    const result = parseCalendarAnswer(answer([event, { ...event, ...change }]));
    assert.equal(result.events.length, 0);
    assert.ok(result.error);
  }
  assert.ok(parseCalendarAnswer("```calendar-json\n[\n```").error);
  assert.ok(parseCalendarAnswer("只有文字，没有日历").error);
});

test("提取 AI 日历，保留来源和高亮；重复导入保留用户修改", () => {
  const result = parseCalendarAnswer(answer([event, event]));
  assert.equal(result.error, "");
  const first = mergeCalendarEvents([], result.events);
  assert.equal(first.length, 1);
  assert.equal(first[0].notes, event.notes);
  const edited = [{ ...first[0], notes: "我的备注", time: "", priority: "low" as const }];
  assert.deepEqual(mergeCalendarEvents(edited, result.events), edited);
  assert.equal(mergeCalendarEvents(edited, [{ ...event, date: "2026-12-02" }]).length, 2);
});

test("日历显示导入的事件、来源备注、高亮与查询入口", async () => {
  await withRenderer(async renderer => {
    const { DecisionCalendar } = await renderer.load("/src/verticals/finance/components/DecisionCalendar.tsx");
    const now = new Date();
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
    const html = renderer.html(DecisionCalendar, { events: [{ ...event, date, id: "fixture" }], onChange: () => {} });
    assert.match(html, /就业数据/);
    assert.match(html, /搜索日历事件/);
    assert.match(html, /跨月查询/);
    assert.match(html, /https:\/\/example.com/);
    assert.match(html, /<mark[^>]*>关注<\/mark>/);
  });
});

test("导入下月事件后定位并跨月显示，不再被当前月份隐藏", async () => {
  await withRenderer(async renderer => {
    const { DecisionCalendar } = await renderer.load("/src/verticals/finance/components/DecisionCalendar.tsx");
    const nextMonth = new Date();
    nextMonth.setDate(1);
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    const date = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, "0")}-01`;
    const props = { events: [{ ...event, date, id: "future" }], onChange: () => {} };
    const hidden = renderer.html(DecisionCalendar, props);
    assert.doesNotMatch(hidden, /就业数据/);
    const revealed = renderer.html(DecisionCalendar, { ...props, reveal: { date, request: 1 } });
    assert.match(revealed, /就业数据/);
    assert.match(revealed, /显示 1 \/ 共 1 项/);
    assert.match(revealed, /查询结果关注等级/);
  });
});
