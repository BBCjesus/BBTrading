import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { boardData } from "../src/finance/market_board.ts";
import { newsData } from "../src/finance/news_hub.ts";

const repository=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");
const python=process.env.BBTRADING_TEST_PYTHON ?? path.resolve(repository,"../test-environment/.venv/Scripts/python.exe");
function fixture(t: { after: (fn:()=>void)=>void }) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"bbtrading-python-boundary-"));
  const local=path.join(root,"scripts","local"); fs.mkdirSync(local,{recursive:true});
  const script='import json,sys\nprint(json.dumps({"items":[],"sources":[],"note":"synthetic","fetched_at":0,"python":sys.executable}))\n';
  for(const name of ['market_board.py','news_hub.py'])fs.writeFileSync(path.join(local,name),script.replaceAll('\\n','\n'));
  const previous=process.env.BBTRADING_PYTHON;
  process.env.BBTRADING_PYTHON=python;
  t.after(()=>{
    if(previous===undefined)delete process.env.BBTRADING_PYTHON;else process.env.BBTRADING_PYTHON=previous;
    const resolved=path.resolve(root),temp=path.resolve(os.tmpdir())+path.sep;
    assert.ok(resolved.startsWith(temp)&&path.basename(resolved).startsWith('bbtrading-python-boundary-'));
    fs.rmSync(resolved,{recursive:true,force:true});
  });
  assert.equal(fs.existsSync(path.join(root,'.venv')),false);
  return root;
}
test('market Python is selected from the explicit instance even when app/.venv is absent',async t=>{
  const root=fixture(t);
  const value=await boardData(root,{mode:'catalog'}) as {python:string};
  assert.equal(path.resolve(value.python),path.resolve(python));
});
test('news/archive Python is selected from the explicit instance even when app/.venv is absent',async t=>{
  const root=fixture(t);
  const value=await newsData(root,{mode:'flash'},{archive:true}) as unknown as {python:string};
  assert.equal(path.resolve(value.python),path.resolve(python));
});
