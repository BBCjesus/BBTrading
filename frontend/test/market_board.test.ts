import test from "node:test";
import assert from "node:assert/strict";
import { withRenderer, textOf } from "./helpers/render.ts";
test("所有市场同屏分组展示，不再使用切换标签，不显示虚构报价", async () => {
 await withRenderer(async r => {
  const { MarketBoard } = await r.load("/src/verticals/finance/components/MarketBoard.tsx");
  const html = r.html(MarketBoard, {}), text = textOf(html);
  const groups = ["A股", "亚太", "美股", "币安合约", "商品宏观", "其他"];
  for (const label of groups) assert.ok(text.includes(label));
  for (let i = 1; i < groups.length; i++) assert.ok(text.indexOf(groups[i-1]!) < text.indexOf(groups[i]!));
  assert.doesNotMatch(html, /role="tab"|role="tablist"/);
  assert.equal((html.match(/<h3/g) ?? []).length, 6);
  assert.match(text, /币安合约.*其他.*地下城与勇士 · 安徽2区 · 游戏币/);
  assert.match(text, /尚无可用行情/);
  assert.doesNotMatch(html, /<dialog/);
 });
});

test("旧分组自定义标的兼容归类，隐藏列表和完整标的保留", async () => {
 await withRenderer(async r => {
  const { readGlobalMarketConfig } = await r.load("/src/verticals/finance/components/MarketBoard.tsx");
  const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const entries = [
   ["sh000300", "A股/港股", "A股"], ["00700.HK", "A股/港股", "亚太"],
   ["hkHSI", "A股/港股", "亚太"], ["N225", "海外", "亚太"], ["KS200", "海外", "亚太"],
   ["AAPL", "海外", "美股"], ["NDX", "海外", "美股"], ["binance:SQQQUSDT", "币安合约", "币安合约"],
   ["GC", "商品宏观", "商品宏观"], ["SPX", "美股", "美股"],
  ];
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: () => JSON.stringify({ hidden: ["hidden-fixture"], custom: entries.map(([symbol, group]) => ({symbol, name: symbol, kind: "index", group})) }) } });
  try {
   const result = readGlobalMarketConfig();
   assert.deepEqual(result.hidden, ["hidden-fixture"]);
   assert.equal(result.custom.length, entries.length);
   assert.deepEqual(result.custom.map((item: {symbol: string; group: string}) => [item.symbol, item.group]), entries.map(([symbol,,group]) => [symbol,group]));
  } finally {
   if (before) Object.defineProperty(globalThis, "localStorage", before);
   else Reflect.deleteProperty(globalThis, "localStorage");
  }
 });
});
