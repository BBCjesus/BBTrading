import test from "node:test";
import assert from "node:assert/strict";
import {newsRequest} from "../src/finance/news_hub.ts";
test("资讯入口限制来源模式、代码、日期，拒绝任意URL与命令参数",()=>{
 assert.deepEqual(newsRequest({mode:"watch",symbol:"600118",category:"questions"}),{mode:"watch",arg:"600118",category:"questions"});
 assert.equal(newsRequest({mode:"calendar",date:"2026-11-08"}).arg,"2026-11-08");
 const invalid:Record<string,string>[]=[{mode:"https://example.com"},{mode:"watch",symbol:"../../.env"},{mode:"calendar",date:"2026-02-31"},{mode:"calendar",date:"2026-11-08;whoami"},{mode:"watch",symbol:"600118",category:"shell"}];
 for(const q of invalid)assert.throws(()=>newsRequest(q));
});
import { retainNews, NEWS_RECEIVING_PAUSED } from "../src/finance/news_hub.ts";
test("资讯页已恢复按需取数，失败来源保留原时间与旧条目",()=>{
 assert.equal(NEWS_RECEIVING_PAUSED,false);
 const previous={items:[{id:"a",source:"A",time:"old"}],sources:[{source:"A",ok:true}],note:"old",fetched_at:1};
 const result=retainNews({items:[{id:"b",source:"B",time:"new"}],sources:[{source:"A",ok:false},{source:"B",ok:true}],note:"partial",fetched_at:2},previous);
 assert.deepEqual(result.items.map(item=>item.id),["a","b"]);assert.equal(result.items[0]!.time,"old");assert.match(result.note,/保留/);
});
