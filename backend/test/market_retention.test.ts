import assert from "node:assert/strict";
import test from "node:test";
import { retainQuotes } from "../src/finance/market_board.ts";

test("失败保留原始报价及时间，成功的其他标的仍更新，缺失不填零",()=>{
  const old={items:[{key:"a",price:10,quote_time:100,source:"来源A"},{key:"b",price:20,quote_time:100}]};
  const next={items:[{key:"a",price:null},{key:"b",price:21,quote_time:200},{key:"c",price:null}]};
  const result=retainQuotes(next,old);
  assert.deepEqual(result.items?.[0],{...old.items[0],stale:true,note:"；本轮更新失败，保留原报价时间"});
  assert.deepEqual(result.items?.[1],next.items[1]);
  assert.equal(result.items?.[2]?.price,null);
  assert.equal(old.items[0]?.price,10);
});

test("历史源失败时保留整份旧走势，不拼接不同来源",()=>{
 const old={bars:[[1,10,11,9,12,100]],source:"旧来源",coverage_note:"旧口径"};
 const result=retainQuotes({bars:[],error:"来源失败"},old);
 assert.deepEqual(result.bars,old.bars);
 assert.equal((result as typeof old).source,"旧来源");
 assert.equal(result.stale,true);
 assert.match(result.coverage_note!,/失败|原数据时间/);
});
