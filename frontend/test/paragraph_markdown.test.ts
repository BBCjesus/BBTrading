import assert from "node:assert/strict";
import test from "node:test";
import { splitBlocks } from "../src/verticals/finance/lib/blackboard/editor.js";
import { withRenderer } from "./helpers/render.ts";

test("复用黑板分段不丢原始Markdown、空行、附件和代码围栏",()=>{
 for(const source of ["", "\n\n", "## 标题\n\n**粗体** ==高亮=={blue}\n\n![图片](attachment:synthetic)",
  "```md\n## 代码中的标题\n\n==原文==\n```\n\n- 列表一\n- 列表二\n\n> 引用\n> 继续",
  "| 列一 | 列二 |\n| --- | --- |\n| 1 | 2 |\n\n末段\n",
  "<p>旧笔记里的原文标签</p>"]){
  assert.equal(splitBlocks(source).map(block=>block.source).join("\n"),source);
 }
});

test("共享Markdown渲染保留高亮，禁止源码HTML、危险链接和远程图片",async()=>{
 await withRenderer(async r=>{
  const {MarkdownPreview}=await r.load("/src/verticals/finance/components/MarkdownEditor.tsx");
  const html=r.html(MarkdownPreview,{value:"==重点=={blue}\n\n<script>alert(1)</script>\n\n[危险](javascript:alert(1))\n\n![外部图](https://tracker.example/test.png)"});
  assert.match(html,/<mark/);assert.match(html,/bg-sky-300/);
  assert.doesNotMatch(html,/<script|href="javascript:|<img/);
 });
});
