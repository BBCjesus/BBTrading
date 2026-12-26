import test from "node:test";
import assert from "node:assert/strict";
import {removeGroup,putItem,normalizeWatchBoard,watchPriceTone,type WatchBoardState} from "../src/verticals/finance/lib/watchBoard.ts";
import {withRenderer,textOf} from "./helpers/render.ts";
test("删除分组保留全部标的，重复添加只合并分组",()=>{
 const s:WatchBoardState={revision:1,groups:[{id:"g",name:"重点"},{id:"h",name:"中国"}],items:[{symbol:"300750",name:"宁德时代",kind:"stock",groups:["g"]}]};
 const next=putItem(s,{symbol:"300750",name:"新名字",kind:"stock",groups:["h"]});
 assert.equal(next.items.length,1);assert.deepEqual(next.items[0]!.groups,["g","h"]);
 const deleted=removeGroup(next,"g");assert.equal(deleted.items.length,1);assert.deepEqual(deleted.items[0]!.groups,["h"]);assert.equal(deleted.groups.length,1);
 assert.deepEqual(s.items[0]!.groups,["g"]);
});

test("勾选移除本组标的时只移除本组成员，未勾选时保留跨组关系",()=>{
 const state:WatchBoardState={revision:7,groups:[{id:"a",name:"关注"},{id:"b",name:"持仓"}],items:[
  {symbol:"600519",name:"茅台",kind:"stock",groups:["a","b"]},
  {symbol:"300750",name:"宁德",kind:"stock",groups:["a"]},
  {symbol:"00700.HK",name:"腾讯",kind:"stock",groups:["b"]},
  {symbol:"600118",name:"卫星",kind:"stock",groups:[]},
 ]};
 const before=structuredClone(state);
 const retained=removeGroup(state,"a");
 assert.equal(retained.items.length,4);
 assert.deepEqual(retained.items[0]!.groups,["b"]);
 const removed=removeGroup(state,"a",true);
 assert.deepEqual(removed.items.map(x=>x.symbol),["00700.HK","600118"]);
 assert.deepEqual(removed.groups,[{id:"b",name:"持仓"}]);
 assert.deepEqual(removed.items[0]!.groups,["b"]);
 assert.deepEqual(state,before);
});
test("首页自选提供全部页签、分组编辑和添加标的入口",async()=>{
 await withRenderer(async r=>{const {WatchBoard}=await r.load("/src/verticals/finance/components/WatchBoard.tsx");const html=r.html(WatchBoard,{}),text=textOf(html);
 for(const label of ["全部","编辑分组","添加标的","名称 / 代码","最新价","涨跌幅"])assert.ok(text.includes(label));
 assert.match(html,/role="tab" aria-selected="true"/);assert.doesNotMatch(html,/<dialog/);
 });
});
test("统一搜索保留合约身份、匹配指数别名，空输入无提示",async()=>{
 await withRenderer(async r=>{const {WatchSymbolSearch,catalogMatches}=await r.load("/src/verticals/finance/components/WatchSymbolSearch.tsx");
 const contracts=[{symbol:"SQQQUSDT",base:"SQQQ",name:"SQQQUSDT"}];
 assert.equal(catalogMatches("sqqq",[],contracts)[0].symbol,"binance:SQQQUSDT");
 assert.equal(catalogMatches("sqqq",[],contracts)[0].kind,"contract");
 assert.equal(catalogMatches("纳斯达克",[{symbol:"NDX",name:"纳斯达克100",group:"美股"}],[])[0].kind,"index");
 assert.deepEqual(catalogMatches("",[],contracts),[]);
 const html=r.html(WatchSymbolSearch,{value:"",picked:null,onChange:()=>{},onPick:()=>{}});
 assert.doesNotMatch(html,/role="listbox"|role="status"|role="alert"|<select/);
 });
});
test("旧合约纠正类型并合并分组，不修改原记录",()=>{
 const s:WatchBoardState={revision:3,groups:[],items:[{symbol:"SQQQUSDT",kind:"stock",name:"我的SQQQ",groups:["a"]},{symbol:"binance:SQQQUSDT",kind:"contract",name:"SQQQUSDT",groups:["b"]}]};
 const n=normalizeWatchBoard(s);assert.equal(n.items.length,1);assert.equal(n.items[0]!.kind,"contract");assert.equal(n.items[0]!.name,"我的SQQQ");assert.deepEqual(n.items[0]!.groups,["a","b"]);assert.equal(s.items.length,2);
});
test("自选默认统一红涨绿跌，仍保留用户主动选择的配色",()=>{
 const cn={symbol:"600118",kind:"stock" as const,name:"中国卫星",groups:[]};
 const us={...cn,symbol:"SQQQ"};const contract={...cn,symbol:"binance:SQQQUSDT",kind:"contract" as const};
 assert.equal(watchPriceTone(cn,1),"text-danger");assert.equal(watchPriceTone(cn,-1),"text-success");
 assert.equal(watchPriceTone(us,1),"text-danger");assert.equal(watchPriceTone(contract,1),"text-danger");assert.equal(watchPriceTone(contract,-1),"text-success");assert.equal(watchPriceTone(us,1,"green-up"),"text-success");assert.equal(watchPriceTone(contract,null),"text-foreground");
});
