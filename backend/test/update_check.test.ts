import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { updateAction, updateStatus } from "../src/update_check.ts";

test("local release status ignores legacy update state and never performs network requests", async () => {
  const dataRoot = fs.mkdtempSync(path.join(os.tmpdir(), "bbtrading-update-"));
  fs.writeFileSync(path.join(dataRoot, "update.json"), JSON.stringify({ enabled: true, latest: { url: "https://example.invalid" } }));
  const original = fs.readFileSync(path.join(dataRoot, "update.json"));
  const result = await updateStatus({ repoRoot: dataRoot, dataRoot, current: "1.0.0",
    fetchImpl: async () => { throw new Error("unexpected network request"); } }, { force: true });
  assert.equal(result.current, "1.0.0");
  assert.equal(result.enabled, false);
  assert.equal(result.update_available, false);
  assert.equal(result.latest, null);
  assert.deepEqual(fs.readFileSync(path.join(dataRoot, "update.json")), original);
});
test("online update cannot be enabled through a legacy action", async () => {
  await assert.rejects(updateAction({ repoRoot: ".", dataRoot: "." }, { action: "enable" }), /本机受审发布/);
});
