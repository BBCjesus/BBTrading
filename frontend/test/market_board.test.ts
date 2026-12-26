import test from "node:test";
import assert from "node:assert/strict";
import { withRenderer, textOf } from "./helpers/render.ts";
test("所有市场同屏分组展示，不再使用切换标签，不显示虚构报价", async () => {
 await withRenderer(async r => {
  const { MarketBoard } = await r.load("/src/verticals/finance/components/MarketBoard.tsx");
  const html = r.html(MarketBoard, {}), text = textOf(html);
  for (const label of ["A股", "亚太", "美股", "商品宏观"]) assert.ok(text.includes(label));
  assert.doesNotMatch(html, /role="tab"|role="tablist"/);
  assert.equal((html.match(/<h3/g) ?? []).length, 4);
  assert.doesNotMatch(text, /A股\/港股|海外|地下城与勇士/);
  assert.match(text, /尚无可用行情/);
  assert.doesNotMatch(html, /<dialog/);
 });
});

test("旧全球分组迁移保留手动标的和隐藏设置",async()=>{
 const stored={hidden:["sh000300"],custom:[
  {symbol:"00700.HK",name:"腾讯",kind:"stock",group:"A股/港股"},
  {symbol:"600519",name:"茅台",kind:"stock",group:"A股/港股"},
  {symbol:"N225",name:"日经",kind:"index",group:"海外"},
  {symbol:"AAPL",name:"苹果",kind:"stock",group:"海外"},
 ]};
 const prior=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
 Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:()=>JSON.stringify(stored)}});
 try {
  await withRenderer(async r=>{
   const {readGlobalMarketConfig}=await r.load("/src/verticals/finance/components/MarketBoard.tsx");
   const result=readGlobalMarketConfig();
   assert.deepEqual(result.hidden,stored.hidden);
   assert.deepEqual(result.custom.map((x:any)=>x.group),["亚太","A股","亚太","美股"]);
   assert.deepEqual(result.custom.map((x:any)=>x.symbol),stored.custom.map(x=>x.symbol));
   assert.equal(stored.custom[0]!.group,"A股/港股");
  });
 } finally {if(prior)Object.defineProperty(globalThis,"localStorage",prior);else Reflect.deleteProperty(globalThis,"localStorage");}
});
