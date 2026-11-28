import assert from "node:assert/strict";
import test from "node:test";
import { createInvestmentChatTask } from "../src/verticals/finance/lib/investmentChatTask.ts";

test("切走取消订阅后请求仍完成并保存到原卡，其他卡不会收到回复", async () => {
  let finish!: (text: string) => void;
  let saved = "";
  const a = createInvestmentChatTask([], async messages => { saved = JSON.stringify(messages); });
  const b = createInvestmentChatTask([], async () => {});
  const unsubscribe = a.subscribe(() => {});
  const running = a.submit("搜索事件", "card-a", async ({ signal }) => {
    assert.equal(signal.aborted, false);
    return new Promise(resolve => { finish = resolve; });
  }, "agent");
  assert.equal(a.snapshot().loading, true);
  unsubscribe();
  finish("已经查到事件");
  await running;
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(a.snapshot().loading, false);
  assert.equal(a.snapshot().msgs.at(-1)?.content, "已经查到事件");
  assert.match(saved, /已经查到事件/);
  assert.deepEqual(b.snapshot().msgs, []);
});

test("刷新遗留、失败、空回答和手动停止都有明确内容，不留下空气泡", async () => {
  const recovered = createInvestmentChatTask([{ role: "assistant", content: "", partial: true }], async () => {});
  assert.match(recovered.snapshot().msgs[0]!.content, /中断/);
  const orphan = createInvestmentChatTask([{ role: "user", content: "上次的问题" }], async () => {});
  assert.match(orphan.snapshot().msgs.at(-1)!.content, /中断/);
  for (const send of [async () => "", async () => { throw new Error("连接失败"); }]) {
    const task = createInvestmentChatTask([], async () => {});
    await task.submit("问题", "session", send);
    assert.match(task.snapshot().msgs.at(-1)!.content, /本轮未完成/);
    assert.equal(task.snapshot().loading, false);
    assert.ok(task.snapshot().err);
  }
  let finish!: (text: string) => void;
  const stopped = createInvestmentChatTask([], async () => {});
  const pending = stopped.submit("问题", "session", async () => new Promise(resolve => { finish = resolve; }));
  stopped.abort();
  finish("迟到的回复");
  await pending;
  assert.match(stopped.snapshot().msgs.at(-1)!.content, /已停止/);
  assert.equal(stopped.snapshot().loading, false);
});

test("后端忙碌提示不会建议连续重发，也不把它说成检索失败", async () => {
  const task = createInvestmentChatTask([], async () => {});
  await task.submit("问题", "session", async () => { throw Object.assign(new Error("会话正忙"), { code: "chat_busy" }); });
  assert.match(task.snapshot().msgs.at(-1)!.content, /上一轮仍在处理/);
  assert.match(task.snapshot().msgs.at(-1)!.content, /没有启动新的检索/);
  assert.doesNotMatch(task.snapshot().msgs.at(-1)!.content, /可重新发送/);
  assert.equal(task.snapshot().err, null);
});
