import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";


test("页面放进 AI 输入框的文字：只填当前这一页放的；输入框按行数撑高，最多 8 行", async () => {
  const server = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), server: { middlewareMode: true }, appType: "custom" });
  try {
    const { draftFor } = await server.ssrLoadModule("/src/core/ai/pageContext.tsx");
    const d = { text: "第 1 步", seq: 3, key: "sector:pcb" };
    assert.equal(draftFor(d, "sector:pcb"), "第 1 步");
    assert.equal(draftFor(d, "sector:hbm"), null, "换了页才收到的丢掉，不填进另一页的对话");
    assert.equal(draftFor(d, ""), null, "当前没有可聊的页面");
    assert.equal(draftFor({ ...d, key: "" }, ""), null);
    assert.equal(draftFor(null, "sector:pcb"), null);

    const { AiComposer } = await server.ssrLoadModule("/src/core/ai/AiMessages.tsx");
    const rows = (value?: string) => /rows="(\d+)"/.exec(renderToStaticMarkup(createElement(AiComposer, {
      placeholder: "问", disabled: false, onSend: () => {}, value, onValueChange: () => {},
    })))?.[1];
    assert.equal(rows(undefined), "1");
    assert.equal(rows(""), "1");
    assert.equal(rows("一行"), "1");
    assert.equal(rows("第一行\n第二行\n第三行"), "3");
    assert.equal(rows(Array.from({ length: 20 }, (_, i) => `第 ${i} 行`).join("\n")), "8");
  } finally { await server.close(); }
});
