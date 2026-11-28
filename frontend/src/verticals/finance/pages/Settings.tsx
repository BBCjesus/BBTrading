import { Link, useSearchParams } from "react-router-dom";
import { Check, KeyRound, LoaderCircle, RefreshCw, ShieldCheck, Sparkles, Terminal, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAiPage } from "../../../core/ai/pageContext";
import { GlassCard } from "@/components/ui/GlassCard";
import { backend, friendlyAgentError, type LocalAgentStatus, type NewspaperModelSettings, type ProductInfo } from "@/lib/backend";
import { API_MODELS, CODEX_MODEL_CHOICES, PROVIDER_BASE, SUBSCRIPTION_MODELS, apiPresetForSaved, isCliProvider, modelNameForPreset, providerOfModel, type ProviderId } from "@/lib/ai-models";
import { clearLlm, saveLlm } from "@/lib/llm";
import { clearUserLlm, INVESTMENT_LLM_KEY, LLM_KEY, saveUserLlm } from "@/lib/llmStore";
import { testAndSaveAi } from "@/lib/aiConnection";
import { useAiRuntime } from "@/hooks/useAiRuntime";
import { UpdateSettingsCard } from "@/components/UpdateSettingsCard";
import { SecContactCard } from "@/components/SecContactCard";

/**
 * 「接入 AI」—— Agent 运行时是产品的一部分；用户只在这里选择模型、填自己的 key。
 *
 * 🔴 口径与开源版 BBTrading 对齐（那一份经过真实用户验证）：
 *    配置**只存本地 localStorage**，随请求发给**本机**后端，后端拼进临时 env 交给引擎。
 *    **配置文件 / 日志 / 账本一个字节都碰不到。**
 *
 * ⚠️ 上一版这页是**只读**的，理由是"密钥只从环境变量读"。那在终端里启动没问题，
 *    但浏览器 UI 里没有可操作的接入入口。现在浏览器产品只认用户明确保存的配置，
 *    不会在未选择时回落到后端默认模型。
 *
 * 🔴 **订阅档免 key**：用这台机器上用户自己装好、登录好的 Codex / Claude Code / WorkBuddy，一个字都不用填；
 *    登录发生在各自的 CLI 里，本页不代办登录、不读取也不保存它们的凭据。
 */

function Row({ k, v, mono }: { k: string; v: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-baseline gap-3 border-b border-border/40 py-2 text-sm last:border-0">
      <span className="w-24 shrink-0 text-muted-foreground">{k}</span>
      <span className={mono ? "min-w-0 flex-1 break-all font-mono text-xs" : "min-w-0 flex-1 break-all"}>{v}</span>
    </div>
  );
}

const INPUT = "w-full rounded-lg border border-border bg-background/60 px-3 py-2 text-sm";

const VERIFICATION_TEXT: Record<string, string> = {
  verified: "已用真实 key 实测可用", unsupported: "实测不可用", untested: "有模板，还没用真实 key 实测",
};

/**
 * #50:WorkBuddy 装在自动检测找不到的盘或文件夹时,在这里填安装位置。
 * 保存在本机后台(数据目录里),对话、六阶段研究与体检都按它找;只认 WorkBuddy / CodeBuddy 的程序。
 */
function WorkBuddyLocation({ status, onSave }: { status: LocalAgentStatus | undefined; onSave: (path: string | null) => Promise<void> }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const custom = status?.custom_path === true;
  // 存着位置但程序已被移走 / 卸载:custom 为 false,也要能清除,否则这条失效记录永远清不掉
  const saved = status?.saved_path === true;
  if (!status || (status.status !== "not_installed" && status.status !== "probe_failed" && !custom && !saved)) return null;
  const submit = async (path: string | null) => {
    setBusy(true); setError("");
    try {
      await onSave(path);
      setValue("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  };
  return (
    <div className="space-y-2 rounded-lg border border-border/60 bg-muted/25 p-3 text-xs leading-relaxed text-muted-foreground">
      {custom || saved ? (
        <div className="flex flex-wrap items-center gap-2">
          <span>{custom ? "正在使用你指定的 WorkBuddy 位置。" : "你之前指定的 WorkBuddy 位置现在找不到程序了（可能已移动或卸载）。"}</span>
          <button onClick={() => void submit(null)} disabled={busy}
            className="rounded-md px-2 py-1 text-xs text-primary ring-1 ring-primary/30 hover:bg-primary/10 disabled:cursor-wait disabled:opacity-60">
            恢复自动检测
          </button>
        </div>
      ) : (
        <p>
          WorkBuddy 装在别的盘或文件夹？把它的<b className="text-foreground">安装文件夹</b>填在这里。
          不知道在哪：右键桌面上的 WorkBuddy 图标，选「打开文件所在的位置」，复制地址栏里的路径。
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <input value={value} onChange={(e) => { setValue(e.target.value); setError(""); }}
          onKeyDown={(e) => { if (e.key === "Enter" && value.trim() && !busy) void submit(value); }}
          placeholder={"例如 D:\\Program Files\\WorkBuddy"} aria-label="WorkBuddy 安装位置"
          className={`${INPUT} min-w-0 flex-1 font-mono text-xs`} />
        <button onClick={() => void submit(value)} disabled={busy || !value.trim()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary/15 px-3 py-2 text-xs font-medium text-primary ring-1 ring-primary/30 hover:bg-primary/25 disabled:cursor-not-allowed disabled:opacity-60">
          {busy && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}
          {busy ? "正在检测…" : custom || saved ? "换成这个位置" : "保存并检测"}
        </button>
      </div>
      {error && <p className="text-destructive">{error}</p>}
    </div>
  );
}

/** 保存 / 清除 / 提示 —— 两档共用，分开写迟早只改一边 */
type ConnectionMode = "subscription" | "api";

function ConnectionModes({ mode, onChange, apiHint, disabled }: {
  mode: ConnectionMode;
  onChange: (mode: ConnectionMode) => void;
  apiHint: string;
  disabled?: boolean;
}) {
  return <div className="mb-4 grid gap-3 sm:grid-cols-2">
    {([
      ["subscription", "订阅接入", Sparkles, "使用本机已登录的订阅，无需 API Key。"],
      ["api", "API 接入", KeyRound, apiHint],
    ] as const).map(([id, label, Icon, hint]) => <button key={id} type="button"
      onClick={() => onChange(id)} aria-pressed={mode === id} disabled={disabled}
      className="glass p-5 text-left hover:border-primary/40 aria-pressed:ring-1 aria-pressed:ring-primary/60 disabled:opacity-60">
      <div className="flex items-center gap-2">
        <Icon className="h-5 w-5 text-primary" />
        <span className="font-semibold">{label}</span>
        {mode === id && <Check className="ml-auto h-4 w-4 text-primary" />}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
    </button>)}
  </div>;
}

const SAVE_BUTTON = "inline-flex items-center gap-1.5 rounded-lg bg-primary/15 px-4 py-2 text-sm font-medium text-primary ring-1 ring-primary/30 hover:bg-primary/25 disabled:cursor-wait disabled:opacity-60";

function ActionRow(
  { onSave, configured, onForget, msg, msgErr, busy }:
  { onSave: () => void | Promise<void>; configured: boolean; onForget: () => void; msg: string; msgErr: string; busy: boolean },
) {
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <button onClick={onSave} disabled={busy}
        className={SAVE_BUTTON}>
        {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
        {busy ? "正在实测连接…" : "测试并保存"}
      </button>
      {configured && (
        <button onClick={onForget}
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:text-destructive">
          <Trash2 className="h-4 w-4" /> 清除
        </button>
      )}
      {msg && <span className="text-xs text-primary">{msg}</span>}
      {msgErr && <span className="text-xs text-destructive">{msgErr}</span>}
    </div>
  );
}

function NewspaperModelCard() {
  const [mode, setMode] = useState<"subscription" | "api">("subscription");
  const [settings, setSettings] = useState<NewspaperModelSettings | null>(null);
  const [provider, setProvider] = useState("");
  const [model, setModel] = useState<string>(CODEX_MODEL_CHOICES[0].id);
  const [baseURL, setBaseURL] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const option = settings?.options.find(item => item.id === provider);
  const subscription = mode === "subscription";
  const custom = provider === "openai-compatible";

  useEffect(() => {
    const controller = new AbortController();
    void backend.newspaperModel(controller.signal).then(data => {
      setSettings(data);
      const savedProvider = data.selection?.provider;
      setMode(savedProvider && savedProvider !== "cli-codex" ? "api" : "subscription");
      setProvider(savedProvider ?? (data.options.some(item => item.id === "cli-codex") ? "cli-codex" : ""));
      setModel(data.selection?.model ?? CODEX_MODEL_CHOICES[0].id);
      setBaseURL(data.selection?.baseURL ?? "");
    }).catch(() => {
      if (!controller.signal.aborted) setError("暂时无法读取出刊设置，请确认 BBTrading 后台已重启。");
    });
    return () => controller.abort();
  }, []);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!option || busy || settings?.locked) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      setSettings(await backend.saveNewspaperModel(subscription
        ? { provider, model }
        : { provider, model: model.trim(), ...(custom ? { baseURL: baseURL.trim() } : {}) }));
      setMessage("连接通过，后台将在下一轮检查时使用这个模型。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败，请重试。");
    } finally { setBusy(false); }
  }

  function pickMode(method: ConnectionMode) {
    if (!settings || mode === method) return;
    setMode(method);
    const saved = settings.selection;
    const next = settings.options.find(item => item.id === saved?.provider && (item.id === "cli-codex") === (method === "subscription"));
    setProvider(next?.id ?? (method === "subscription" ? "cli-codex" : ""));
    setModel(next ? saved?.model ?? (saved?.provider === "cli-codex" ? CODEX_MODEL_CHOICES[0].id : next.model ?? "") : CODEX_MODEL_CHOICES[0].id);
    setBaseURL(next ? saved?.baseURL ?? "" : "");
    setMessage("");
    setError("");
  }

  return <div>
    <p className="mb-3 text-sm text-muted-foreground">{settings?.selection
      ? "配置成功 · 目前使用的模型：" + (settings.selection.model ?? (settings.selection.provider === "cli-codex" ? CODEX_MODEL_CHOICES[0].name : settings.options.find(item => item.id === settings.selection?.provider)?.label))
      : settings ? "使用后台默认 AI 来源" : error ? "出刊配置暂不可用" : "正在读取出刊配置…"}</p>
    <ConnectionModes mode={mode} onChange={pickMode} disabled={!settings || busy || settings.locked}
      apiHint="选择模型，API Key 由后台从环境变量读取。" />
    <GlassCard className="mb-4">
    {settings && <form className="space-y-4 text-sm" onSubmit={save}>
      <fieldset disabled={busy || settings.locked} className="space-y-4">
        {subscription ? <div className="space-y-3"><div className="grid gap-2 sm:grid-cols-3"><div className="flex items-center gap-2.5 rounded-lg border border-primary/60 bg-primary/10 px-3 py-2.5">
          <Terminal className="h-4 w-4 text-primary" />
          <span className="text-sm font-medium">{option?.label ?? "Codex 订阅"}</span>
          <Check className="h-3.5 w-3.5 text-primary" />
        </div></div><label className="block space-y-1 text-xs"><span>Codex 模型</span><select className={INPUT} value={model} onChange={event => setModel(event.target.value)}>
          {CODEX_MODEL_CHOICES.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label></div> : <label className="block space-y-1 text-xs">
          <span>选择模型</span>
          <select className={INPUT} value={provider} onChange={event => {
            const id = event.target.value;
            setProvider(id);
            setModel(settings.options.find(item => item.id === id)?.model ?? "");
            if (id !== provider) setBaseURL("");
            setMessage("");
            setError("");
          }}>
            <option value="">请选择</option>
            {settings.options.filter(item => (item.id === "cli-codex") === subscription).map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>}
        {!subscription && <label className="block space-y-1 text-xs">
          <span>模型名称</span>
          <input className={INPUT} value={model} onChange={event => setModel(event.target.value)} required maxLength={160} />
        </label>}
        {custom && <label className="block space-y-1 text-xs">
          <span>Base URL</span>
          <input className={INPUT} value={baseURL} onChange={event => setBaseURL(event.target.value)}
            type="url" placeholder="https://你的网关地址/v1" required maxLength={500} />
        </label>}
      </fieldset>
      {subscription && <p className="text-xs text-muted-foreground">使用本机已登录的 Codex 订阅，并在每次调用时固定指定所选模型。如需登录，在终端运行 <code>codex login</code>。</p>}
      {option?.envKey && <p className="text-xs text-muted-foreground">后台从环境变量 <code>{option.envKey}</code> 读取密钥。设置变量后请重启 BBTrading。</p>}
      {settings.locked && <p className="text-xs text-muted-foreground">仅本机访问模式可以修改出刊模型。</p>}
      <button type="submit" disabled={busy || settings.locked || !option || !model.trim() || (custom && !baseURL.trim())}
        className={SAVE_BUTTON}>
        {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
        {busy ? "正在实测连接…" : "测试并保存"}
      </button>
    </form>}
    {message && <p role="status" className="mt-2 text-xs text-primary">{message}</p>}
    {error && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
    </GlassCard>
  </div>;
}

export function AiSettingsPage() {
  const [params] = useSearchParams();
  const tab = params.get("type") === "newspaper" ? "newspaper" : "investment";
  return <div>
    <PageHeader title="配置 AI" />
    <nav aria-label="AI 配置类型" className="mb-4 flex flex-wrap gap-2">
      {([["newspaper", "出刊 AI"], ["investment", "投研 AI"]] as const).map(([key, label]) =>
        <Link key={key} to={"/settings/ai?type=" + key} aria-current={tab === key ? "page" : undefined}
          className="rounded-lg border border-border px-4 py-2 text-sm aria-[current=page]:border-primary aria-[current=page]:text-primary">
          {label}
        </Link>)}
    </nav>
    {tab === "newspaper" ? <NewspaperModelCard /> : <Settings investment />}
  </div>;
}

export function Settings({ investment = false }: { investment?: boolean } = {}) {
  const storageKey = investment ? INVESTMENT_LLM_KEY : LLM_KEY;
  const title = investment ? "配置投研 AI" : "接入 AI";
  const runtime = useAiRuntime(storageKey);
  const [info, setInfo] = useState<ProductInfo | null>(null);
  const [agents, setAgents] = useState<LocalAgentStatus[]>([]);
  const [err, setErr] = useState("");
  const [agentErr, setAgentErr] = useState("");
  const existing = runtime.config?.source ?? null;
  const existingIsCli = existing ? isCliProvider(existing.provider) : false;

  const [mode, setMode] = useState<"subscription" | "api">(existing && !existingIsCli ? "api" : "subscription");
  const existingCliId = existing && existingIsCli && SUBSCRIPTION_MODELS.some((x) => x.id === existing.model)
    ? existing.model : (SUBSCRIPTION_MODELS[0]?.id ?? "");
  const [cliId, setCliId] = useState(existingCliId);
  const [codexModel, setCodexModel] = useState(existing?.provider === "cli-codex" && CODEX_MODEL_CHOICES.some(x => x.id === existing.model)
    ? existing.model : "gpt-6.1-sol");
  const first = API_MODELS[0]!;   // 清单是编译期常量,非空
  const [apiId, setApiId] = useState(apiPresetForSaved(existing));
  const [baseURL, setBaseURL] = useState(existing && !existingIsCli ? existing.baseURL : (PROVIDER_BASE[first.provider] ?? ""));
  const [modelName, setModelName] = useState(existing && !existingIsCli ? existing.model : first.id);
  const [apiKey, setApiKey] = useState(existing && !existingIsCli ? existing.apiKey : "");
  const [configured, setConfigured] = useState(Boolean(existing));
  const [msg, setMsg] = useState("");
  const [msgErr, setMsgErr] = useState("");
  const [testing, setTesting] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const refreshTail = useRef<Promise<void>>(Promise.resolve());

  const refreshAgents = useCallback((): Promise<void> => {
    // 初次检测、「重新检测」、保存 WorkBuddy 位置全部排进同一条队列；任何旧请求都不能晚回来覆盖新状态。
    const run = refreshTail.current.catch(() => { /* 上一轮失败不阻塞下一轮 */ }).then(async () => {
      try {
        setAgents(await backend.localAgents());
        setAgentErr("");
      } catch (e) {
        setAgentErr(e instanceof Error ? e.message : String(e));
      }
    });
    refreshTail.current = run;
    return run;
  }, []);

  useEffect(() => {
    backend.product()
      .then(setInfo)
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
    void refreshAgents();
  }, [refreshAgents]);

  const agentOf = (provider: ProviderId) => agents.find((x) => x.provider === provider);

  const saveCodeBuddyPath = (path: string | null): Promise<void> => {
    // 排进检测队列:先发出的检测不能晚回来,把刚保存的结果盖掉
    const run = refreshTail.current.catch(() => { /* 上一轮失败不阻塞这一轮 */ }).then(async () => {
      const st = await backend.setCodeBuddyPath(path);
      setAgents((xs) => xs.some((x) => x.provider === st.provider) ? xs.map((x) => x.provider === st.provider ? st : x) : [...xs, st]);
      setAgentErr("");
    });
    refreshTail.current = run;
    return run;
  };

  /**
   * 这一家模板的**实测状态**（由后端下发，前端不写死一份）。
   * 🔴 "目录里有这份模板" ≠ "实测过"：按文件存在来标会在界面上造出**假的「已实测」**。
   */
  const verificationOf = (pv: ProviderId): string => info?.provider_templates?.[pv] ?? "";
  const tag = (pv: ProviderId): string => {
    const st = verificationOf(pv);
    if (!st) return "";
    if (st === "verified") return "（已实测）";
    if (st === "unsupported") return "（实测不可用）";
    if (st === "untested") return "（有模板·未实测）";
    return "（模板读不了）";
  };
  const pickApi = (id: string) => {
    const m = API_MODELS.find((x) => x.id === id);
    if (!m) return;
    setApiId(id); setModelName(modelNameForPreset(id)); setBaseURL(PROVIDER_BASE[m.provider] ?? "");
    setMsg(""); setMsgErr("");
  };

  const say = (ok: string) => { setMsg(ok); setMsgErr(""); };
  const oops = (bad: string) => { setMsg(""); setMsgErr(bad); };

  const apiConfig = () => {
    if (!modelName.trim()) return oops("Model 不能空");
    if (!apiKey.trim()) return oops("API Key 不能空");
    const pv = providerOfModel(apiId);
    if (!baseURL.trim() && pv === "openai-compatible") return oops("自填端点必须给出 Base URL");
    if (/[{<][A-Za-z_]/.test(baseURL)) return oops("Base URL 里还有占位符没替换（把 {…} 换成你自己的值）");
    return { provider: pv, baseURL: baseURL.trim(), apiKey: apiKey.trim(), model: modelName.trim() };
  };

  const testAndSaveApi = async () => {
    const cfg = apiConfig();
    if (!cfg) return;
    setTesting(true); setMsg(""); setMsgErr("");
    try {
      await testAndSaveAi(cfg, { read: () => localStorage.getItem(storageKey), probe: backend.llmProbe, save: investment ? value => saveUserLlm(value, storageKey) : saveLlm });
      setConfigured(true); say("连接成功，已保存。");
    } catch (e) {
      oops(friendlyAgentError(e));
    } finally { setTesting(false); }
  };

  const testAndSaveCli = async () => {
    const m = SUBSCRIPTION_MODELS.find((x) => x.id === cliId);
    const detected = m ? agentOf(m.provider) : undefined;
    if (!m || !detected?.available) return oops(detected?.detail ?? (agentErr || "这台机器还没有检测到可用的本地 Agent"));
    const cfg = { provider: m.provider, baseURL: "", apiKey: "", model: m.provider === "cli-codex" ? codexModel : m.id };
    setTesting(true); setMsg(""); setMsgErr("");
    try {
      await testAndSaveAi(cfg, { read: () => localStorage.getItem(storageKey), probe: backend.llmProbe, save: investment ? value => saveUserLlm(value, storageKey) : saveLlm });
      setConfigured(true); say(`「${m.name}」连接成功，已保存。`);
    } catch (e) { oops(friendlyAgentError(e)); }
    finally { setTesting(false); }
  };

  /** 用户在终端里装好 / 登录好 CLI 之后回到这页:重新检测,不用刷新页面 */
  const recheck = async () => {
    setRechecking(true);
    try { await refreshAgents(); } finally { setRechecking(false); }
  };

  const forget = () => {
    // 🔴 清不掉要说出来：吞掉异常的话界面写"已清除"、旧 key 还在，下一次提问照样发出去
    try {
      if (investment) clearUserLlm(storageKey);
      else clearLlm();
      setApiKey(""); setConfigured(false); say("已清除。再次使用 AI 功能前需要重新连接。");
    } catch (e) { oops(e instanceof Error ? e.message : String(e)); }
  };

  useAiPage({
    key: "settings",
    title,
    // 🔴 **只放模型的名字，绝不放 key**。这段 context 会随提问发出去 ——
    //    把密钥拼进来等于用户在这一页填的东西被原样送进对话历史。
    context:
      (configured
        ? `用户自己配的模型：${mode === "subscription" ? (cliId === "codex" ? codexModel : cliId) : modelName}（provider ${mode === "subscription" ? (cliId === "codex" ? "cli-codex" : providerOfModel(cliId)) : providerOfModel(apiId)}）。`
        : "用户还没连接 AI。") +
      (info
        ? (info.provider.profile
          ? `后台默认 AI 来源：${info.provider.label ?? info.provider.profile}（${info.provider.kind === "local_agent" ? "本机订阅 Agent" : "模型 API"}）` +
            (info.provider.kind === "api" ? `｜密钥变量 ${info.provider.env_key ?? "—"} ${info.provider.key_present ? "已设置" : "未设置"}` : "")
          : "后台没有配置默认 AI 来源") +
          `｜默认模型 ${String(info.defaults.model ?? "—")}｜产品版本 ${info.version}`
        : "还没读到后端配置。"),
    suggestions: ["Agent 运行时和模型有什么区别", "我现在用的是哪个模型", "我的 key 会被发到哪里"],
  });

  return (
    <div>
      {!investment && <PageHeader title={title} />}
      <section className="rounded-lg border p-4 text-sm"><h2 className="font-semibold">浏览器数据备份</h2><p className="my-2 text-muted-foreground">查看本机导出状态，下载或恢复决策卡、对话和浏览器偏好。不包含登录凭据和 API 密钥。</p><button type="button" className="rounded border px-3 py-2" onClick={() => window.dispatchEvent(new Event("legion-browser-backup-open"))}>打开浏览器备份</button></section>
      <p className="mb-3 text-sm text-muted-foreground">
      {runtime.config ? "配置成功 · 目前使用的模型：" + (runtime.config.source.provider === "cli-codex"
        ? CODEX_MODEL_CHOICES.find(model => model.id === runtime.config?.source.model)?.name ?? codexModel
        : SUBSCRIPTION_MODELS.find(model => model.provider === runtime.config?.source.provider)?.name ?? runtime.config.source.model) : "尚未配置投研 AI"}
      </p>
      {err && <p role="alert" className="mb-3 text-xs text-destructive">无法连接本机后台。{err}</p>}

      <ConnectionModes mode={mode} onChange={setMode} apiHint="选择模型并填写 API Key。" />

      <GlassCard className="mb-4">
        {mode === "subscription" ? (
          <div className="space-y-3 text-sm">
            {agentErr && <p className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-xs text-destructive">本机 Agent 状态检测失败：{agentErr}</p>}
            <div className="grid gap-2 sm:grid-cols-3">
              {SUBSCRIPTION_MODELS.map((m) => {
                const on = cliId === m.id;
                const detected = agentOf(m.provider);
                const disabled = !detected?.available;
                const badge = detected?.status === "ready" ? "可用"
                  : detected?.status === "not_authenticated" ? "未登录"
                    : detected?.status === "not_installed" ? "未安装"
                      : detected?.status === "probe_failed" || agentErr ? "检测失败" : "检测中";
                return (
                  <button key={m.id} disabled={disabled} onClick={() => { setCliId(m.id); setMsg(""); setMsgErr(""); }}
                    className={`flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                      disabled ? "cursor-not-allowed border-border/50 opacity-55"
                        : on ? "border-primary/50 bg-primary/10" : "border-border hover:bg-muted/40"}`}>
                    <Terminal className={`h-4 w-4 shrink-0 ${on ? "text-primary" : "text-muted-foreground"}`} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-medium">
                        {m.name}
                        <span className={`rounded px-1 py-0.5 text-[9px] ${detected?.available ? "bg-success/15 text-success" : "bg-muted/60 text-muted-foreground"}`}>{badge}</span>
                        {on && <Check className="h-3.5 w-3.5 text-primary" />}
                      </div>
                      <div className="truncate text-[11px] text-muted-foreground">{m.description}</div>
                      <div className="mt-0.5 truncate text-[10px] text-muted-foreground" title={detected?.detail}>
                        {detected?.version ?? detected?.detail ?? "正在读取本机状态"}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            {cliId === "codex" && <label className="block max-w-sm space-y-1 text-xs"><span>Codex 模型</span><select className={INPUT} value={codexModel} onChange={event => setCodexModel(event.target.value)}>
              {CODEX_MODEL_CHOICES.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select></label>}
            <details className="text-xs text-muted-foreground">
              <summary className="cursor-pointer">WorkBuddy 安装位置</summary>
              <WorkBuddyLocation status={agentOf("cli-codebuddy")} onSave={saveCodeBuddyPath} />
            </details>
            {SUBSCRIPTION_MODELS.some((m) => agentOf(m.provider)?.status !== "ready") && (
              <button type="button" onClick={() => void recheck()} disabled={rechecking}
                className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline disabled:cursor-wait disabled:opacity-60">
                <RefreshCw className={`h-3.5 w-3.5 ${rechecking ? "animate-spin" : ""}`} />
                {rechecking ? "正在重新检测…" : "已在终端装好或登录？重新检测"}
              </button>
            )}
            <ActionRow onSave={testAndSaveCli} configured={configured} onForget={forget} msg={msg} msgErr={msgErr} busy={testing} />
          </div>
        ) : (
          <div className="space-y-4 text-sm">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">选择模型</label>
              <select value={apiId} onChange={(e) => pickApi(e.target.value)} className={INPUT}>
                {API_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}{tag(m.provider)} —— {m.description}
                  </option>
                ))}
              </select>

            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Base URL</label>
              <input value={baseURL} onChange={(e) => { setBaseURL(e.target.value); setMsg(""); setMsgErr(""); }}
                placeholder="https://api.deepseek.com" className={`${INPUT} font-mono text-xs`} />
              {/* 百炼系模板留了占位让用户替换 —— 没替换后端会拒，这里先说清楚 */}
              {/[{<][A-Za-z_]/.test(baseURL) && (
                <p className="mt-1 text-[11px] text-destructive">把 {"{…}"} 换成你自己的值（百炼控制台里的 WorkspaceId）</p>
              )}
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Model</label>
              <input value={modelName} onChange={(e) => { setModelName(e.target.value); setMsg(""); setMsgErr(""); }}
                placeholder="模型名称" className={`${INPUT} font-mono text-xs`} />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">API Key</label>
              <input type="password" value={apiKey} onChange={(e) => { setApiKey(e.target.value); setMsg(""); setMsgErr(""); }}
                placeholder="sk-…" className={`${INPUT} font-mono text-xs`} />
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
                密钥保存在当前浏览器，点击「忘记配置」可清除。
              </p>
            </div>
            <ActionRow onSave={testAndSaveApi} configured={configured} onForget={forget} msg={msg} msgErr={msgErr} busy={testing} />
          </div>
        )}
      </GlassCard>

      {!investment && <><NewspaperModelCard />
      {info && (
        <details className="mb-4 rounded-xl border border-border/60 bg-card/20 p-3">
          <summary className="cursor-pointer text-xs font-medium text-muted-foreground">高级运行信息</summary>
          <div className="mt-3 space-y-4">
          <GlassCard>
            <div className="mb-3 flex items-center gap-2">
              <Terminal className="h-4 w-4 text-primary" />
              <h3 className="font-semibold">后台默认 AI 来源</h3>
              {info.provider.kind === "api" && (
                <span
                  className={`ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${
                    info.provider.key_present ? "bg-success/15 text-success" : "bg-destructive/15 text-destructive"
                  }`}
                >
                  {info.provider.key_present ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                  {info.provider.key_present ? "凭据就绪" : "缺凭据"}
                </span>
              )}
            </div>
            <p className="mb-2 text-xs leading-relaxed text-muted-foreground">
              页面始终用你在上面选的来源；后台默认只给命令行研究和直接调用本机接口的 Agent 用。
            </p>
            {info.provider.profile ? (
              <>
                <Row k="来源" v={info.provider.label ?? info.provider.profile} />
                <Row k="模板" v={info.provider.profile} mono />
                <Row k="类型" v={info.provider.kind === "local_agent" ? "本机订阅 Agent（用它自己的登录）" : "模型 API（Chat Completions）"} />
                {info.provider.kind === "api" && (
                  <>
                    <Row k="端点" v={info.provider.base_url ?? "—"} mono />
                    <Row k="实测" v={VERIFICATION_TEXT[info.provider.verification ?? ""] ?? "—"} />
                    <Row
                      k="密钥来自"
                      v={
                        <span className="inline-flex items-center gap-1.5">
                          {/* 🔴 只说"设没设",不说"是什么" */}
                          <span className="font-mono text-xs">${info.provider.env_key ?? "—"}</span>
                          <span className="text-muted-foreground">{info.provider.key_present ? "· 已设置" : "· 未设置"}</span>
                        </span>
                      }
                    />
                  </>
                )}
                <Row k="默认模型" v={String(info.defaults.model ?? "(未指定)")} />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">没有配置。</p>
            )}
            {info.config_error && <p className="mt-2 text-xs text-destructive">{info.config_error}</p>}
            {info.ignored_legacy.length > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                这些是 v1 的旧配置，v2 已不再使用，可以删掉：<span className="font-mono">{info.ignored_legacy.join("、")}</span>
              </p>
            )}
          </GlassCard>

          <GlassCard>
            <div className="mb-2 flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-primary" />
              <h3 className="font-semibold">要改后台默认?</h3>
            </div>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground">
              <li>
                改数据根(见下方)里 <span className="font-mono text-xs">config.json</span> 的{" "}
                <span className="font-mono text-xs">provider.profile</span>,或设环境变量{" "}
                <span className="font-mono text-xs">BBTRADING_PROVIDER</span>:模型 API 填模板名(见{" "}
                <span className="font-mono text-xs">providers/</span> 目录),本机订阅填{" "}
                <span className="font-mono text-xs">cli-claude</span> / <span className="font-mono text-xs">cli-codex</span> /{" "}
                <span className="font-mono text-xs">cli-codebuddy</span>
              </li>
              <li>用模型 API 时,在启动服务的那个终端里 <span className="font-mono text-xs">export</span> 该模板要求的密钥变量</li>
              <li>重启服务;回到这一页看「凭据就绪」</li>
            </ol>
            <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground/80">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
              密钥不要写进配置文件 —— 配置文件会被读进产品,也可能被一起拷走。
            </p>
          </GlassCard>

          <GlassCard>
            <h3 className="mb-2 font-semibold">数据与路径</h3>
            <Row k="产品版本" v={info.version} />
            <Row k="数据根" v={info.paths.data_root} mono />
            <Row k="Python" v={info.paths.python} mono />
            <Row k="配置来源" v={info.sources.join("  ←  ")} mono />
          </GlassCard>
          </div>
        </details>
      )}

      <div className="mb-4"><SecContactCard /></div>
      <div className="mb-4"><UpdateSettingsCard /></div></>}


    </div>
  );
}
