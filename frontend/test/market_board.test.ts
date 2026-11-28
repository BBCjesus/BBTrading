import test from "node:test";
import assert from "node:assert/strict";
import { withRenderer, textOf } from "./helpers/render.ts";
test("所有市场同屏分组展示，不再使用切换标签，不显示虚构报价", async () => {
 await withRenderer(async r => {
  const { MarketBoard } = await r.load("/src/verticals/finance/components/MarketBoard.tsx");
  const html = r.html(MarketBoard, {}), text = textOf(html);
  for (const label of ["A股/港股", "海外", "商品宏观", "币安合约", "其他"]) assert.ok(text.includes(label));
  assert.doesNotMatch(html, /role="tab"|role="tablist"/);
  assert.equal((html.match(/<h3/g) ?? []).length, 5);
  assert.match(text, /币安合约.*其他.*地下城与勇士 · 安徽2区 · 游戏币/);
  assert.match(text, /尚无可用行情/);
  assert.doesNotMatch(html, /<dialog/);
 });
});
