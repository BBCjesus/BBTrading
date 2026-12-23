import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
const stateSchema=z.object({revision:z.number().int().nonnegative(),groups:z.array(z.object({id:z.string().min(1).max(64),name:z.string().trim().min(1).max(24)})).max(20),items:z.array(z.object({symbol:z.string().min(1).max(32),name:z.string().max(80),kind:z.enum(["stock","index","contract"]),groups:z.array(z.string().max(64)).max(20)})).max(100)});
export function validateWatchBoard(input:unknown) {
 const value=stateSchema.parse(input),ids=new Set(value.groups.map(group=>group.id));
 if(ids.has("all")||ids.size!==value.groups.length||new Set(value.groups.map(group=>group.name.toLowerCase())).size!==value.groups.length||new Set(value.items.map(item=>item.symbol)).size!==value.items.length||value.items.some(item=>item.groups.some(id=>!ids.has(id))))throw new Error("invalid watch groups");
 return value;
}
export function readWatchBoard(root:string) {
 const file=path.join(root,"watch-board.json");
 if(!fs.existsSync(file))return {revision:0,groups:[],items:[],initialized:false};
 return {...stateSchema.parse(JSON.parse(fs.readFileSync(file,"utf8"))),initialized:true};
}
export function writeWatchBoard(root:string,input:unknown) {
 const parsed=stateSchema.safeParse(input);
 if(!parsed.success)return {status:400,data:{error:"分组或自选格式错误，最多20组、100个标的"}};
 const next=parsed.data,old=readWatchBoard(root);
 if(next.revision!==old.revision)return {status:409,data:{error:"另一页面已修改自选，请刷新后重试"}};
 const ids=new Set(next.groups.map(g=>g.id));
 if(ids.has("all")||new Set(next.groups.map(g=>g.name.toLowerCase())).size!==next.groups.length||ids.size!==next.groups.length||new Set(next.items.map(i=>i.symbol)).size!==next.items.length||next.items.some(i=>i.groups.some(g=>!ids.has(g))))return {status:400,data:{error:"分组或标的重复/不存在"}};
 const value={...next,revision:old.revision+1};
 fs.mkdirSync(root,{recursive:true});
 const file=path.join(root,"watch-board.json"),temp=file+".tmp";
 fs.writeFileSync(temp,JSON.stringify(value,null,2),{mode:0o600});fs.renameSync(temp,file);
 return {status:200,data:{...value,initialized:true}};
}
