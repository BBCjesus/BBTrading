import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import test from 'node:test';
import {initializeContainer,containerEnv,readClaudeToken} from '../src/container_runtime.ts';
import {createContainerWeb} from '../src/container_web.ts';
import {newspaperModelLocked} from '../src/finance/newspaper.ts';
import {readNewspaperPlan} from '../src/finance/newspaper_plan.ts';
import {localSubscriptionEnv,claudeArgs,codexArgs,codeBuddyArgs} from '../src/local_agent_runtime.ts';
const root=path.resolve(import.meta.dirname,'../../.local/docker-verification');fs.mkdirSync(root,{recursive:true});

test('容器与Windows共用三套出刊默认值，重建入口不修改已有计划',()=>{
 const state=initializeContainer(fs.mkdtempSync(path.join(root,'windows-parity-')));
 const ctx={dataRoot:state.data};const plans=readNewspaperPlan(ctx);
 assert.equal(plans.plan.enabled,false);assert.equal(plans.plan.hours,6);
 assert.deepEqual(plans.daily.plan,{enabled:false,time:'09:00'});
 assert.deepEqual(plans.weekly.plan,{enabled:false,time:'22:00',weekday:0});
 const dir=path.join(state.data,'newspaper');fs.mkdirSync(dir,{recursive:true});
 const saved='{"enabled":false,"time":"11:00"}';fs.writeFileSync(path.join(dir,'daily-schedule.json'),saved);
 initializeContainer(state.root);assert.equal(fs.readFileSync(path.join(dir,'daily-schedule.json'),'utf8'),saved);
 assert.equal(readNewspaperPlan(ctx).daily.plan.time,'11:00');
});
test('独立初始化保留已有数据、计划和口令，损坏配置不覆盖',()=>{
 const dir=fs.mkdtempSync(path.join(root,'state-')),state=initializeContainer(dir);
 const token=fs.readFileSync(path.join(state.config,'access.token'),'utf8');
 fs.writeFileSync(path.join(state.data,'fictional.json'),'{"fictional":true}');
 initializeContainer(dir);assert.equal(fs.readFileSync(path.join(state.config,'access.token'),'utf8'),token);
 assert.equal(fs.existsSync(path.join(state.data,'newspaper/schedule.json')),false);
 fs.writeFileSync(path.join(state.config,'config.json'),'{broken');assert.throws(()=>initializeContainer(dir));
 assert.equal(fs.readFileSync(path.join(state.config,'config.json'),'utf8'),'{broken');
});
test('缺失配置时不把已有业务实例初始化为默认设置',()=>{
 const dir=fs.mkdtempSync(path.join(root,'partial-'));fs.mkdirSync(path.join(dir,'data'),{recursive:true});
 fs.writeFileSync(path.join(dir,'data','fictional.json'),'{}');
 assert.throws(()=>initializeContainer(dir),/拒绝重新初始化/);
 assert.equal(fs.existsSync(path.join(dir,'config/config.json')),false);
});
test('已有实例丢失访问口令时明确失败，不生成不同口令',()=>{
 const dir=fs.mkdtempSync(path.join(root,'lost-token-'));fs.mkdirSync(path.join(dir,'config'),{recursive:true});
 fs.writeFileSync(path.join(dir,'config/config.json'),'{}');
 assert.throws(()=>initializeContainer(dir),/缺少访问口令/);
 assert.equal(fs.existsSync(path.join(dir,'config/access.token')),false);
});
test('三家订阅使用持久目录和受控参数，不继承API密钥；OAuth文件只供Claude',()=>{
 const state=initializeContainer(fs.mkdtempSync(path.join(root,'agents-')));
 const env=containerEnv({OPENAI_API_KEY:'fake',ANTHROPIC_API_KEY:'fake',CODEBUDDY_AUTH_TOKEN:'fake',BBTRADING_PROVIDER:'wrong'},state,root);
 assert.equal(env.BBTRADING_PROVIDER,undefined);assert.equal(env.BBTRADING_SCHEDULER,'off');
 fs.writeFileSync(path.join(state.agents,'claude/oauth-token'),'synthetic-oauth');env.CLAUDE_CODE_OAUTH_TOKEN=readClaudeToken(state)!;
 for(const agent of ['codex','claude','codebuddy'] as const){const child=localSubscriptionEnv(env,agent);
  assert.equal(child.OPENAI_API_KEY,undefined);assert.equal(child.ANTHROPIC_API_KEY,undefined);assert.equal(child.CODEBUDDY_AUTH_TOKEN,undefined);
  assert.equal(child.CLAUDE_CODE_OAUTH_TOKEN,agent==='claude'?'synthetic-oauth':undefined);
  assert.equal(child.HOME,path.join(state.agents,agent));
 }
 assert.equal(localSubscriptionEnv(env,'codex').CODEX_HOME,path.join(state.agents,'codex'));
 assert.equal(localSubscriptionEnv(env,'claude').CLAUDE_CONFIG_DIR,path.join(state.agents,'claude'));
 assert.ok(claudeArgs('mock').includes('--strict-mcp-config'));assert.ok(codexArgs('mock',root).includes('--ephemeral'));
 assert.ok(codeBuddyArgs('mock').includes('--no-session-persistence'));
 assert.equal(newspaperModelLocked({BBTRADING_REMOTE:'1'}),true);
 assert.equal(newspaperModelLocked(env),false);
});
test('Web鉴权、来源、SPA、代理流和精确可信代理边界',async t=>{
 const dist=fs.mkdtempSync(path.join(root,'web-'));fs.writeFileSync(path.join(dist,'index.html'),'synthetic-spa');
 const api=http.createServer((req,res)=>{assert.equal(req.headers.authorization,'Bearer synthetic-internal');assert.equal(req.headers.cookie,undefined);assert.equal(req.headers.origin,'http://127.0.0.1');res.end(req.url);});
 await new Promise<void>(r=>api.listen(0,'127.0.0.1',r));
 const apiPort=(api.address() as {port:number}).port;
 const token='synthetic-access-token-00000000000000';
 const web=createContainerWeb({dist,apiPort,apiToken:()=> 'synthetic-internal',accessToken:token});
 await new Promise<void>(r=>web.listen(0,'127.0.0.1',r));
 t.after(()=>{web.closeAllConnections();web.close();api.closeAllConnections();api.close();});
 const base=`http://127.0.0.1:${(web.address() as {port:number}).port}`;
 assert.equal((await fetch(base)).status,401);
 const login=await fetch(base+'/?access='+token,{redirect:'manual'});assert.equal(login.status,303);assert.match(login.headers.get('set-cookie')!,/HttpOnly/);
 const headers={cookie:`vra_access=${token}`};
 assert.equal(await (await fetch(base+'/settings/data',{headers})).text(),'synthetic-spa');
 assert.equal((await fetch(base+'/assets/missing.js',{headers})).status,404);
 assert.equal((await fetch(base+'/api/health',{headers:{...headers,origin:'https://evil.invalid'}})).status,403);
 assert.equal((await fetch(base+'/api/health',{headers:{...headers,'sec-fetch-site':'cross-site'}})).status,403);
 assert.equal(await (await fetch(base+'/api/health?mock=1',{headers:{...headers,origin:base,'x-forwarded-host':'evil.invalid'}})).text(),'/health?mock=1');
 assert.equal(await (await fetch(base+'/api?mock=1',{headers})).text(),'/?mock=1');
 const secure=createContainerWeb({dist,apiPort,apiToken:()=>'',accessToken:token,publicUrl:'https://trading.example',trustedProxies:[]});
 await new Promise<void>(r=>secure.listen(0,'127.0.0.1',r));t.after(()=>{secure.closeAllConnections();secure.close();});
 assert.equal((await fetch(`http://127.0.0.1:${(secure.address() as {port:number}).port}`,{headers:{host:'trading.example','x-forwarded-proto':'https'}})).status,403);
 const trusted=createContainerWeb({dist,apiPort,apiToken:()=>{throw new Error('synthetic private detail');},accessToken:token,publicUrl:'https://trading.example',trustedProxies:['127.0.0.1']});
 await new Promise<void>(r=>trusted.listen(0,'127.0.0.1',r));t.after(()=>{trusted.closeAllConnections();trusted.close();});
 const endpoint=`http://127.0.0.1:${(trusted.address() as {port:number}).port}`;
 const raw=(route:string,extra:Record<string,string>={})=>new Promise<{status:number;headers:http.IncomingHttpHeaders;body:string}>((resolve,reject)=>{
  http.get(endpoint+route,{headers:{host:'trading.example',...extra}},res=>{let body='';res.on('data',chunk=>body+=chunk);res.on('end',()=>resolve({status:res.statusCode!,headers:res.headers,body}));}).on('error',reject);
 });
 const accepted=await raw('/?access='+token);
 assert.equal(accepted.status,303);assert.match(accepted.headers['set-cookie']!.join(';'),/Secure/);
 const unavailable=await raw('/api/health',{...headers,origin:'https://trading.example'});
 assert.equal(unavailable.status,502);assert.doesNotMatch(unavailable.body,/private detail/);
});
