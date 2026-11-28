import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
const read=(name: string)=>fs.readFileSync(new URL(`../../frontend/src/${name}`,import.meta.url),"utf8");
test("BBTrading entry retains market, news, investment and AI configuration routes",()=>{
  const router=read("verticals/finance/liteRouter.tsx");
  for(const entry of ['MarketBoard','WatchBoard','pages/News','pages/DecisionWorkspace','pages/Settings']) assert.ok(router.includes(entry),entry);
  for(const route of ['/news','/investment','/settings/ai']) assert.ok(router.includes(`"${route}"`),route);
});
test("product layout has its own identity and no developer attribution or repository links",()=>{
  const layout=read("verticals/finance/components/layout/LiteLayout.tsx");
  assert.match(layout,/BBTrading/); assert.doesNotMatch(layout,/https?:|github|开源致谢/i);
});
