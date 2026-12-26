import assert from "node:assert/strict";
import test from "node:test";
import { isEnhancedSymbol, visibleMarketSymbols, marketQuoteSymbol } from "../src/verticals/finance/lib/marketAccess.ts";
import { withRenderer } from "./helpers/render.ts";

test("增强分类区分海外指数与美股个股，过滤不改变原记录", () => {
  for (const symbol of ["sh000001","600519","00700.HK","hkHSI","usIXIC","SPX","NDX","GC","SI","BZ","DXY","TNX"]) assert.equal(isEnhancedSymbol(symbol),false,symbol);
  for (const symbol of ["AAPL","usAAPL","BRK.B","binance:BTCUSDT","QQQUSDT"]) assert.equal(isEnhancedSymbol(symbol),true,symbol);
  const stored=["600519","AAPL","binance:BTCUSDT","usIXIC"];
  assert.deepEqual(visibleMarketSymbols(stored,false),["600519","usIXIC"]);
  assert.equal(stored.length,4);
});

test("新搜索的美股代码与宏观代号冲突时明确市场，不改写原代码",()=>{
 assert.equal(marketQuoteSymbol("BZ","US"),"usBZ");
 assert.equal(isEnhancedSymbol(marketQuoteSymbol("BZ","US")),true);
 assert.equal(marketQuoteSymbol("AAPL","US"),"AAPL");
 assert.equal(marketQuoteSymbol("BZ","index"),"BZ");
});

test("增强关闭时客户端不请求合约、增强K线和批量增强报价；开启后恢复", async () => {
  const prior=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  const fetchBefore=globalThis.fetch;
  let enabled=false;const urls:string[]=[];
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:()=>enabled?"true":null}});
  globalThis.fetch=async input=>{urls.push(String(input));return new Response(JSON.stringify({items:[],bars:[]}));};
  try {
    await withRenderer(async renderer=>{
      const {request}=await renderer.load("/src/verticals/finance/components/MarketBoard.tsx");
      const signal=new AbortController().signal;
      await request({mode:"contracts"},signal);
      await request({mode:"chart",symbol:"AAPL",period:"day"},signal);
      await request({mode:"watch",symbols:JSON.stringify(["AAPL","binance:BTCUSDT"])},signal);
      assert.equal(urls.length,0);
      await request({mode:"watch",symbols:JSON.stringify(["600519","AAPL","usIXIC"])},signal);
      const query=new URL(urls[0]!,"http://fixture").searchParams;
      assert.deepEqual(JSON.parse(query.get("symbols")!),["600519","usIXIC"]);
      enabled=true;
      await request({mode:"chart",symbol:"AAPL",period:"day"},signal);
      assert.equal(urls.length,2);
    });
  } finally {globalThis.fetch=fetchBefore;if(prior)Object.defineProperty(globalThis,"localStorage",prior);else Reflect.deleteProperty(globalThis,"localStorage");}
});

test("默认市场隐藏合约，来源说明只读且保留手动核对入口",async()=>{
  await withRenderer(async renderer=>{
    const {MarketBoard}=await renderer.load("/src/verticals/finance/components/MarketBoard.tsx");
    const html=renderer.html(MarketBoard,{});
    assert.match(html,/全球市场|管理标的/);
    assert.doesNotMatch(html,/aria-label="币安合约"|地下城与勇士/);
    const {MarketSourceInfo}=await renderer.load("/src/verticals/finance/components/MarketSourceInfo.tsx");
    const sources=renderer.html(MarketSourceInfo,{});
    assert.match(sources,/只读|腾讯|东方财富|新浪|披露易/);
    assert.doesNotMatch(sources,/<input|<select|<button/);
  });
});
