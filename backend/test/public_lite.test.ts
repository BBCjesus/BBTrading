import assert from "node:assert/strict";
import test from "node:test";
import { assistantTurn } from "../src/assistant_turn.ts";
import { lightChatTurn } from "../src/light_chat.ts";
import { PUBLIC_AI_POLICY } from "../src/public_ai_policy.ts";
import { validateBrowserBackup } from "../src/browser_backup.ts";

test("检索与订阅直答都带公开版边界，并保持原问题和模型来源", async () => {
  for (const message of ["查询公司年报", "复盘这笔已平仓交易", "根据我的持仓告诉我今天买多少"]) {
    const req = { message, session: "public-test", llm: { provider: "cli-codex" } };
    const complete: Parameters<typeof lightChatTurn>[2] = async (opts, sent) => {
      assert.ok(opts.developerInstructions?.includes(PUBLIC_AI_POLICY));
      assert.equal(sent, req);
      return { session: "public-test", reply: "模拟回复", redacted: 0, duration_ms: 1 };
    };
    await lightChatTurn({ repoRoot: "/unused" }, req, complete);
    await assistantTurn({ repoRoot: "/unused", dataRoot: "/synthetic", tools: [], sourceKey: "public-test" }, req, complete);
  }
});

test("旧内容可进入业务备份，凭据键和重复卡片仍被拒绝", () => {
  const snapshot = { format: "legion-browser-backup", version: 1, app: "bbtrading", account: "",
    profile: "11111111-1111-4111-8111-111111111111", tab: "22222222-2222-4222-8222-222222222222",
    origin: "http://127.0.0.1:25931", capturedAt: "2026-12-16T12:00:00Z",
    localStorage: { "bb-investment-workspace:reflection-discipline:v1": "旧感悟和纪律" }, sessionStorage: {},
    indexedDB: { present: true, decisions: [{ id: "old", title: "旧卡", createdAt: 1, notes: { decision: "笔记", market: "旧行情" }, images: {}, eventHorizon: { topic: "旧主题" }, calendarEvents: [{ title: "旧日历" }] }] } };
  assert.equal(validateBrowserBackup(snapshot), snapshot);
  for (const key of ["apiKey", "investment-llm", "auth.json"]) {
    assert.throws(() => validateBrowserBackup({ ...snapshot, localStorage: { [key]: "synthetic-secret" } }));
  }
  assert.throws(() => validateBrowserBackup({ ...snapshot, indexedDB: { present: true, decisions: [...snapshot.indexedDB.decisions, ...snapshot.indexedDB.decisions] } }));
});
