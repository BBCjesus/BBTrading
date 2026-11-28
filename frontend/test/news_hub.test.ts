import test from "node:test";
import assert from "node:assert/strict";
import {filterNews,eventGroups,newsUrl,upcomingNews,beijingDay,type NewsItem} from "../src/verticals/finance/lib/newsHub.ts";
import {withRenderer,textOf} from "./helpers/render.ts";
const entry:NewsItem={id:"a",title:"央行利率决定",body:"公司公告只是披露信息",time:"2026-11-09T20:30:00+08:00",source:"测试来源",url:"https://example.com/news",kind:"flash",symbol:"600118",important:true};
test("资讯筛选、事件归类及日历以时间为准，不把预期当实际",()=>{
 assert.equal(filterNews([entry],"600118",true).length,1);assert.equal(filterNews([entry],"不匹配",false).length,0);
 assert.equal(eventGroups([entry])[0]!.id,"rates");assert.equal(upcomingNews([entry],Date.parse("2026-11-10T00:00:00+08:00")).length,0);
 assert.equal(beijingDay(new Date("2026-11-08T17:00:00Z")),"2026-11-09");
 assert.equal(newsUrl("javascript:alert(1)"),"");assert.equal(newsUrl("https://example.com/a"),"https://example.com/a");
});
test("资讯实际渲染来源、原文、收藏，外部内容按文本展示",async()=>{
 await withRenderer(async r=>{const {NewsEntry,NewsState}=await r.load("/src/verticals/finance/components/NewsHub.tsx");
 const html=r.html(NewsEntry,{item:{...entry,title:"<script>坏内容</script>",url:"javascript:alert(1)"},onSave:()=>{}});
 assert.ok(textOf(html).includes("测试来源"));assert.ok(textOf(html).includes("收藏"));assert.doesNotMatch(html,/<script|href="javascript:/);assert.match(html,/&lt;script&gt;/);
 const error=textOf(r.html(NewsState,{data:null,loading:false,error:"来源连接失败"}));assert.ok(error.includes("来源连接失败"));
 });
});
test("经济日历显示零实际值、前值预期与单位",async()=>{
 await withRenderer(async r=>{const {CalendarList}=await r.load("/src/verticals/finance/pages/News.tsx");const html=r.html(CalendarList,{items:[{...entry,kind:"calendar",country:"美国",actual:0,previous:1,forecast:2,unit:"%"}]});const text=textOf(html);for(const label of ["前值","预期","实际 / 状态","美国","单位：%","测试来源"])assert.ok(text.includes(label));assert.doesNotMatch(html,/待公布/);});
});
