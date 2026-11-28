import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {readWatchBoard,writeWatchBoard} from "../src/finance/watch_board.ts";
test("自选持久化与版本冲突保护，非法归属不写入",()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"bb-watch-test-"));
 try{
  assert.equal(readWatchBoard(root).initialized,false);
  const state={revision:0,groups:[{id:"g",name:"重点"}],items:[{symbol:"300750",name:"宁德时代",kind:"stock",groups:["g"]}]};
  assert.equal(writeWatchBoard(root,state).status,200);assert.equal(readWatchBoard(root).revision,1);
  assert.equal(writeWatchBoard(root,state).status,409);assert.equal(readWatchBoard(root).items.length,1);
  assert.equal(writeWatchBoard(root,{...state,revision:1,groups:[]}).status,400);
  assert.equal(writeWatchBoard(root,{revision:1,groups:[],items:state.items.map(i=>({...i,groups:[]}))}).status,200);
  assert.equal(readWatchBoard(root).items.length,1);
 }finally{for(const file of fs.readdirSync(root))fs.unlinkSync(path.join(root,file));fs.rmdirSync(root);}
});
