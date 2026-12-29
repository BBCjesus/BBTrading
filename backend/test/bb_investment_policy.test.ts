import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { FINANCE_PLUGIN } from "../src/finance/plugin.ts";
import { registerPlugin, resetPlugin } from "../src/plugin.ts";
import { makeConfig, stages } from "../src/config.ts";
import { complianceGate } from "../src/gate.ts";
import { applyGate } from "../src/chat.ts";
import { buildStagePrompt } from "../src/finance/stages.ts";
import { stageComplianceErrors } from "../src/validator.ts";

registerPlugin(FINANCE_PLUGIN);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const plan = "假设资金 100000 元、持仓 10%，买入建仓价 100 元，目标价 120 元，止盈 115 元，止损 90 元，加仓至 30%，减仓至 10%，进出场及杠杆方案 2 倍。";

test("BB 显式停用建议内容 gate，各输出字段保留方案", () => {
  assert.equal(FINANCE_PLUGIN.gate.enabled, false);
  assert.deepEqual(FINANCE_PLUGIN.gate.patterns, []);
  assert.deepEqual(FINANCE_PLUGIN.gate.regexps, []);
  assert.equal(complianceGate(plan).ok, true);
  assert.deepEqual(applyGate(plan), { reply: plan, redacted: 0 });
  for (const stage of stages()) {
    assert.deepEqual(stageComplianceErrors(stage, {
      summary: plan, extra_findings: [{ summary: plan }],
      gaps: [{ operation: plan, detail: plan }],
      counter_evidence: [{ claim: plan, counter: plan }],
      decision_points: [{ what_would_change: plan, next_data_point: plan }],
    }), []);
  }
});

test("中美港六阶段均注入许可范围，不再要求拒绝建议", () => {
  for (const [symbol, market] of [["300308", "SZ"], ["AAPL", "US"], ["00700", "HK"]]) {
    const cfg = makeConfig({ repoRoot, symbol, market, runId: `policy-${market}` });
    for (const stage of stages()) {
      const prompt = buildStagePrompt(stage, cfg, { attempt: 1 });
      assert.match(prompt, /BB 自用版允许/);
      assert.doesNotMatch(prompt, /不给投资动作建议|不写建仓|不给建仓|不输出价格锚|不要给任何操作建议|不翻译成仓位或买卖建议|无任何投资动作建议/);
      assert.match(prompt, /calculate/);
    }
  }
  assert.match(FINANCE_PLUGIN.mcpGuide?.boundaries ?? "", /BB 自用版允许/);
});

test("显式停用不能夹带规则；意外空表仍报错", () => {
  try {
    resetPlugin();
    assert.throws(() => registerPlugin({ ...FINANCE_PLUGIN, gate: { ...FINANCE_PLUGIN.gate, patterns: ["x"] } }), /停用时/);
    resetPlugin();
    assert.throws(() => registerPlugin({ ...FINANCE_PLUGIN, gate: { ...FINANCE_PLUGIN.gate, enabled: true } }), /不能是空表/);
  } finally { resetPlugin(); registerPlugin(FINANCE_PLUGIN); }
});
