import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");
test("静默数据台（2026-10 方向 B）：石墨底、橙色主色、方框面板，不用玻璃和光晕，保留可访问性", () => {
  const css = read("index.css");
  // 中性石墨底（饱和度低、不带蓝），亮 / 暗两套橙色主色
  assert.match(css, /--background: 220 10% 6%/);
  assert.match(css, /--card: 228 11% 9%/);
  assert.match(css, /--primary: 16 100% 56%/);
  assert.match(css, /--primary: 17 88% 36%/);
  assert.match(css, /--radius: 8px/);
  // 红涨绿跌：danger 是红、success 是绿
  assert.match(css, /--danger: 359 87% 62%/);
  assert.match(css, /--success: 151 71% 42%/);
  // 每块数据一个方框：面板底色 + 1px 线框，不投影、不模糊、不加光晕
  assert.match(css, /\.glass \{\s*background-color: hsl\(var\(--card\)\);\s*border: 1px solid hsl\(var\(--border\)\);\s*border-radius: var\(--radius\);\s*\}/);
  assert.doesNotMatch(css, /radial-gradient|blur\(|glass-fill|text-shadow: 0 0/);
  // 面板标题条与紧凑表格
  assert.match(css, /\.workspace-panel-head \{[^}]*min-height: 34px;/);
  assert.match(css, /\.data-table :where\(th\) \{/, "表格默认样式用 :where()，单元格上的 text-right / px-* 才能覆盖");
  assert.doesNotMatch(css, /--workspace-grid|217 92% 72%|263 78% 78%|Songti|STSong|Georgia/);
  assert.match(css, /focus-visible/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /@media \(forced-colors: active\)/);
});
