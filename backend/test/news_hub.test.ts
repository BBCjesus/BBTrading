import test from "node:test";
import assert from "node:assert/strict";
import {newsRequest,retainNews,NEWS_RECEIVING_PAUSED} from "../src/finance/news_hub.ts";

test("公开版资讯按需开放，单源失败只保留失败来源旧条目和时间",()=>{
 assert.equal(NEWS_RECEIVING_PAUSED,false);
 const old={items:[{id:"cls",source:"财联社",time:"2026-12-21T10:00:00+08:00"},{id:"old-w",source:"华尔街见闻"}],sources:[],note:"old",fetched_at:100};
 const next={items:[{id:"new-w",source:"华尔街见闻"}],sources:[{source:"财联社",ok:false},{source:"华尔街见闻",ok:true}],note:"new",fetched_at:200};
 const value=retainNews(next,old);
 assert.deepEqual(value.items.map(item=>item.id),["cls","new-w"]);
 assert.equal(value.items[0]!.time,old.items[0]!.time);
 const failed=retainNews({...next,items:[],sources:[{source:"财联社",ok:false}]},old);
 assert.equal(failed.fetched_at,100);
 assert.match(failed.note,/更新失败/);
 assert.equal(old.items.length,2);
});
test("资讯入口限制来源模式、代码、日期，拒绝任意URL与命令参数",()=>{
 assert.deepEqual(newsRequest({mode:"watch",symbol:"600118",category:"questions"}),{mode:"watch",arg:"600118",category:"questions"});
 assert.equal(newsRequest({mode:"calendar",date:"2026-11-08"}).arg,"2026-11-08");
 const invalid:Record<string,string>[]=[{mode:"https://example.com"},{mode:"watch",symbol:"../../.env"},{mode:"calendar",date:"2026-02-31"},{mode:"calendar",date:"2026-11-08;whoami"},{mode:"watch",symbol:"600118",category:"shell"}];
 for(const q of invalid)assert.throws(()=>newsRequest(q));
});
