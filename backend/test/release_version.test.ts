import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
const read=(p:string)=>JSON.parse(fs.readFileSync(new URL(`../../${p}`,import.meta.url),"utf8"));
test("BBTrading version and package identity are consistent across both packages and locks",()=>{
  const version=read("backend/package.json").version;
  assert.match(version,/^\d+\.\d+\.\d+$/);
  for(const dir of ['frontend','backend']) {
    const pkg=read(`${dir}/package.json`), lock=read(`${dir}/package-lock.json`);
    assert.equal(pkg.name,`bbtrading-${dir}`); assert.equal(pkg.version,version);
    assert.equal(lock.version,version); assert.equal(lock.packages[''].version,version);
  }
});
