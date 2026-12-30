import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { saveNewspaperModel, readNewspaperModel, resolveNewspaperWriter } from "../src/finance/newspaper.ts";
import { captureBusiness, allowedBusinessFile } from "../src/application_backup.ts";
import { privateFilePermissions } from "../src/fsutil.ts";
import type { chatCompletion } from "../src/engines/direct_transport.ts";

const repoRoot = path.resolve(import.meta.dirname, "../..");
const root = path.join(repoRoot, ".local/newspaper-credentials-verification");
fs.mkdirSync(root, { recursive: true });
const selection = { provider: "openai-compatible", model: "synthetic", baseURL: "https://example.com/v1" };
const secret = "synthetic-publication-secret-only";
function fixture() {
  return { repoRoot, dataRoot: fs.mkdtempSync(path.join(root, "case-")) };
}
const complete: typeof chatCompletion = async request => ({
  message: { role: "assistant", content: String(request.messages[1]?.content) },
  finishReason: "stop", usage: null, durationMs: 1,
});
const signal = () => new AbortController().signal;

test("非法密钥在连接前拒绝，订阅不能携带 API 密钥", async () => {
  const ctx = fixture();
  let calls = 0;
  const unused: typeof chatCompletion = async request => { calls++; return complete(request); };
  for (const apiKey of ["", "a b", "a\nb", "a".repeat(2049)]) {
    assert.equal((await saveNewspaperModel(ctx, { ...selection, apiKey }, signal(), unused)).ok, false);
  }
  assert.equal((await saveNewspaperModel(ctx, { provider: "cli-codex", apiKey: secret }, signal(), unused)).ok, false);
  assert.equal(calls, 0);
  assert.equal(fs.existsSync(path.join(ctx.dataRoot, "newspaper/model.json")), false);
});

test("保存密钥只授权当前用户，响应和业务备份排除凭据，重新解析沿用保存值", async () => {
  const ctx = fixture();
  const result = await saveNewspaperModel(ctx, { ...selection, apiKey: secret }, signal(), complete);
  assert.equal(result.ok, true);
  const file = path.join(ctx.dataRoot, "newspaper/model.json");
  assert.equal(privateFilePermissions(file).secure, true);
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).apiKey, secret);
  assert.equal(readNewspaperModel(ctx).hasApiKey, true);
  assert.ok(!JSON.stringify(result).includes(secret));
  assert.ok(!JSON.stringify(readNewspaperModel(ctx)).includes('"apiKey"'));
  assert.equal(allowedBusinessFile("newspaper/model.json"), false);
  assert.ok(!JSON.stringify(captureBusiness(ctx)).includes(secret));
  const stored = JSON.parse(fs.readFileSync(file, "utf8"));
  const writer = resolveNewspaperWriter(ctx, stored, async request => {
    assert.equal(request.apiKey, secret);
    return complete(request);
  });
  assert.equal(await writer("S", "U", 1000), "U");
  const retained = await saveNewspaperModel(ctx, { ...selection, model: "new-model" }, signal(), async request => {
    assert.equal(request.apiKey, secret);
    return complete(request);
  });
  assert.equal(retained.ok, true);
  const replaced = await saveNewspaperModel(ctx, { ...selection, apiKey: "synthetic-replacement" }, signal(), complete);
  assert.equal(replaced.ok, true);
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).apiKey, "synthetic-replacement");
});

test("测试失败、取消和替换文件失败保留原配置，不向新端点复用旧密钥", async t => {
  const ctx = fixture();
  assert.equal((await saveNewspaperModel(ctx, { ...selection, apiKey: secret }, signal(), complete)).ok, true);
  const file = path.join(ctx.dataRoot, "newspaper/model.json");
  const before = fs.readFileSync(file, "utf8");
  const failed = await saveNewspaperModel(ctx, { ...selection, apiKey: "synthetic-rejected" }, signal(), async () => { throw Error(secret); });
  assert.equal(failed.ok, false);
  assert.ok(!JSON.stringify(failed).includes(secret));
  let seenKey: string | undefined;
  const other = await saveNewspaperModel(ctx, { ...selection, baseURL: "https://another.example/v1" }, signal(), async request => {
    seenKey = request.apiKey;
    throw Error("synthetic rejection");
  });
  assert.equal(other.ok, false);
  assert.notEqual(seenKey, secret);
  const aborted = new AbortController();
  const cancelled = await saveNewspaperModel(ctx, { ...selection, apiKey: secret }, aborted.signal, async request => {
    aborted.abort();
    return complete(request);
  });
  assert.equal(cancelled.ok, false);
  t.mock.method(fs, "renameSync", () => { throw Error("synthetic rename failure"); });
  assert.equal((await saveNewspaperModel(ctx, { ...selection, apiKey: secret }, signal(), complete)).ok, false);
  assert.equal(fs.readFileSync(file, "utf8"), before);
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ["model.json"]);
});

test("并发保存只接受一个请求，环境变量旧配置继续可用", async () => {
  const ctx = fixture();
  let finish!: () => void;
  const waiting = new Promise<void>(resolve => { finish = resolve; });
  const first = saveNewspaperModel(ctx, { ...selection, apiKey: secret }, signal(), async request => {
    await waiting;
    return complete(request);
  });
  assert.equal((await saveNewspaperModel(ctx, { ...selection, apiKey: "synthetic-second" }, signal(), complete)).ok, false);
  finish();
  assert.equal((await first).ok, true);
  const previous = process.env.BB_NEWSPAPER_API_KEY;
  try {
    process.env.BB_NEWSPAPER_API_KEY = "synthetic-environment-key";
    const old = fixture();
    assert.equal((await saveNewspaperModel(old, selection, signal(), async request => {
      assert.equal(request.apiKey, "synthetic-environment-key");
      return complete(request);
    })).ok, true);
    assert.equal(readNewspaperModel(old).hasApiKey, false);
  } finally {
    if (previous === undefined) delete process.env.BB_NEWSPAPER_API_KEY;
    else process.env.BB_NEWSPAPER_API_KEY = previous;
  }
});

test("自托管模式保存同一份出刊密钥，远程分享模式在连接前拒绝修改", async () => {
  const previous = {
    BBTRADING_REMOTE: process.env.BBTRADING_REMOTE,
    BBTRADING_SELF_HOSTED: process.env.BBTRADING_SELF_HOSTED,
  };
  const ctx = fixture();
  try {
    process.env.BBTRADING_REMOTE = "1";
    process.env.BBTRADING_SELF_HOSTED = "0";
    let calls = 0;
    const mockComplete: typeof chatCompletion = async request => {
      calls++;
      return complete(request);
    };
    assert.equal((await saveNewspaperModel(ctx, { ...selection, apiKey: secret }, signal(), mockComplete)).ok, false);
    assert.equal(calls, 0);
    process.env.BBTRADING_SELF_HOSTED = "1";
    assert.equal((await saveNewspaperModel(ctx, { ...selection, apiKey: secret }, signal(), mockComplete)).ok, true);
    assert.equal(calls, 1);
    assert.equal(readNewspaperModel(ctx).locked, false);
    assert.equal(readNewspaperModel(ctx).hasApiKey, true);
    assert.ok(!JSON.stringify(readNewspaperModel(ctx)).includes(secret));
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
