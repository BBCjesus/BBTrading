import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parseCodexModelPage, readCodexModelCatalog } from "../src/local_agent_runtime.ts";
import { resolveRuntimeProvider } from "../src/runtime_provider.ts";

const root=path.resolve(import.meta.dirname,"../../.local/codex-models-verification");fs.mkdirSync(root,{recursive:true});
function fixture(mode:string){
 const cwd=fs.mkdtempSync(path.join(root,"rpc-")),script=path.join(cwd,"stub.mjs");
 fs.writeFileSync(script,`import readline from 'node:readline';
 const mode=${JSON.stringify(mode)};const send=value=>process.stdout.write(JSON.stringify(value)+'\\n');
 readline.createInterface({input:process.stdin}).on('line',line=>{const req=JSON.parse(line);
 if(!['initialize','initialized','model/list'].includes(req.method))throw Error('Unexpected method');
 if(req.method==='initialize'){send({id:req.id,result:{}});return;}
 if(req.method!=='model/list')return;
 if(mode==='timeout')return;
 if(mode==='error'){send({id:req.id,error:{message:'SYNTHETIC-PRIVATE-TOKEN'}});return;}
 if(req.params.cursor){send({id:req.id,result:{data:[{model:'gpt-future',displayName:'重复'},{model:'gpt-other',displayName:'Other'}],nextCursor:null}});return;}
 send({id:req.id,result:{data:[{model:'gpt-future',displayName:'Future',isDefault:true},{model:'hidden',hidden:true}],nextCursor:'page-2'}});
 });`);
 return {cwd,launch:{file:process.execPath,args:[script]}};
}
test("模型目录拒绝非法响应，只暴露公开字段并过滤隐藏模型",()=>{
 assert.throws(()=>parseCodexModelPage({data:[{model:'bad name'}]}));
 assert.throws(()=>parseCodexModelPage({data:[],nextCursor:42}));
 assert.deepEqual(parseCodexModelPage({data:[{model:'new-model',displayName:'New',secret:'PRIVATE'},{model:'hidden',hidden:true}],nextCursor:null}),{models:[{id:'new-model',name:'New',isDefault:false}],cursor:null});
});
test("stdio模型查询分页去重，不启动对话或生成",async()=>{
 const {cwd,launch}=fixture('ok');const models=await readCodexModelCatalog(launch,{},cwd,3000);
 assert.deepEqual(models.map(item=>item.id),['gpt-future','gpt-other']);
});
test("查询错误不泄露CLI原文，超时后结束子进程",async()=>{
 for(const mode of ['error','timeout']){const {cwd,launch}=fixture(mode);await assert.rejects(readCodexModelCatalog(launch,{},cwd,mode==='timeout'?300:3000),error=>error instanceof Error&&!error.message.includes('SYNTHETIC-PRIVATE-TOKEN'));}
});
test("新Codex模型可原样传递，非法模型名仍拒绝",()=>{
 const result=resolveRuntimeProvider(root,root,{provider:'cli-codex',model:'gpt-future'},{});
 assert.equal(result.runtime,'local-agent');assert.equal(result.runtime==='local-agent'&&result.model,'gpt-future');
 assert.throws(()=>resolveRuntimeProvider(root,root,{provider:'cli-codex',model:'bad model'},{}));
});
