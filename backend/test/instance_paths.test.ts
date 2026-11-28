import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { loadProductConfig } from "../src/productConfig.ts";
import { writeBrowserBackup } from "../src/browser_backup.ts";
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "bbtrading-instance-"));
test("formal instance refuses absent, outside-instance or implicit data/config", () => {
  const root=tmp(), repo=path.join(root,"app"), data=path.join(root,"data"), cfg=path.join(root,"config","user.json");
  fs.mkdirSync(repo); fs.mkdirSync(data); fs.mkdirSync(path.dirname(cfg)); fs.writeFileSync(cfg,"{}");
  const base={ BBTRADING_INSTANCE_ROOT: root, BBTRADING_DATA_ROOT: data, BBTRADING_USER_CONFIG: cfg };
  assert.throws(() => loadProductConfig(repo,{env:{ BBTRADING_INSTANCE_ROOT:root }}), /拒绝/);
  assert.throws(() => loadProductConfig(repo,{env:{...base,BBTRADING_USER_CONFIG:path.join(root,"missing.json")}}), /拒绝/);
  assert.throws(() => loadProductConfig(repo,{env:{...base,BBTRADING_DATA_ROOT:tmp()}}), /拒绝/);
  const loaded=loadProductConfig(repo,{env:base});
  assert.equal(loaded.resolved.dataRoot,data); assert.ok(loaded.sources.includes(cfg));
});
test("browser exports write to the explicit instance directory, and reject invalid keys", () => {
  const root=tmp(), data=path.join(root,"data"), backup=path.join(root,".browser-backups");
  fs.mkdirSync(data); fs.mkdirSync(backup);
  const old=process.env.BBTRADING_BROWSER_BACKUP_ROOT;
  process.env.BBTRADING_BROWSER_BACKUP_ROOT=backup;
  const profile="11111111-1111-4111-8111-111111111111", tab="22222222-2222-4222-8222-222222222222";
  const snapshot={format:"legion-browser-backup",version:1,app:"bbtrading",account:"",profile,tab,
    origin:"http://127.0.0.1:15931",capturedAt:new Date().toISOString(),localStorage:{},sessionStorage:{},indexedDB:{present:false,decisions:[]}};
  try {
    assert.throws(()=>writeBrowserBackup({dataRoot:data},{snapshot:{...snapshot,localStorage:{"vr-llm":"private"}}}), /unsupported browser keys/);
    assert.equal(writeBrowserBackup({dataRoot:data},{snapshot,reason:"manual"}).ok,true);
    assert.ok(fs.existsSync(path.join(backup,profile,`${tab}.json`)));
    assert.equal(fs.existsSync(path.join(data,"browser-backups")),false);
  } finally { if(old===undefined) delete process.env.BBTRADING_BROWSER_BACKUP_ROOT; else process.env.BBTRADING_BROWSER_BACKUP_ROOT=old; }
});
