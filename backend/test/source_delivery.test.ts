import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
const source = (p: string) => fs.readFileSync(new URL(`../../${p}`,import.meta.url),"utf8");
test("source delivery documents one authoritative source and separated formal data",()=>{
  const readme=source("README.md");
  assert.match(readme,/repository/); assert.match(readme,/production/);
  assert.ok(fs.existsSync(new URL("../src/api.ts",import.meta.url)));
  assert.ok(fs.existsSync(new URL("../../frontend/src/main.tsx",import.meta.url)));
  assert.doesNotMatch(readme,/git pull|在线升级/);
});
test("formal launcher uses explicit paths, fixed ports and no dependency installation",()=>{
  const script=source("scripts/start-instance.ps1");
  assert.match(script,/BBTRADING_USER_CONFIG/); assert.match(script,/BBTRADING_BROWSER_BACKUP_ROOT/);
  assert.match(script,/TcpListener/); assert.doesNotMatch(script,/npm (ci|install|update)|pip install/);
});
