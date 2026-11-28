import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
test("version card has no online update toggle, release link or update API call", () => {
  const source = fs.readFileSync(new URL("../src/verticals/finance/components/UpdateSettingsCard.tsx", import.meta.url), "utf8");
  assert.match(source, /BBTrading 版本/);
  assert.match(source, /backend.product\(\)/);
  assert.doesNotMatch(source, /backend.update|https?:|type="checkbox"/);
});
test("about page contains product identity without outbound links or attribution panel", () => {
  const source = fs.readFileSync(new URL("../src/verticals/finance/pages/About.tsx", import.meta.url), "utf8");
  assert.match(source, /BBTrading/);
  assert.doesNotMatch(source, /https?:|开源致谢|MIT License/);
});
