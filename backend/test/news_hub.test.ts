import test from "node:test";
import assert from "node:assert/strict";
import {newsRequest} from "../src/finance/news_hub.ts";
test("资讯入口限制来源模式、代码、日期，拒绝任意URL与命令参数",()=>{
 assert.deepEqual(newsRequest({mode:"watch",symbol:"600118",category:"questions"}),{mode:"watch",arg:"600118",category:"questions"});
 assert.equal(newsRequest({mode:"calendar",date:"2026-11-08"}).arg,"2026-11-08");
 const invalid:Record<string,string>[]=[{mode:"https://example.com"},{mode:"watch",symbol:"../../.env"},{mode:"calendar",date:"2026-02-31"},{mode:"calendar",date:"2026-11-08;whoami"},{mode:"watch",symbol:"600118",category:"shell"}];
 for(const q of invalid)assert.throws(()=>newsRequest(q));
});
