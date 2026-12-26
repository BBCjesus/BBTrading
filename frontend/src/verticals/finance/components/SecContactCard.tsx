import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassCard";
import { backend, type SecContactStatus } from "@/lib/backend";

const INPUT = "w-full rounded-lg border border-border bg-background/60 px-3 py-2 text-sm";
const BUTTON = "inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 hover:bg-muted disabled:opacity-50";

/**
 * AI 设置页的可选 SEC 联系标识，用于官方申报和财务资料访问，不控制行情。
 * 页面只看得到打码后的样子(录屏、截图不露全名和邮箱);环境变量指定的只读。
 */
export function SecContactCard() {
  const [st, setSt] = useState<SecContactStatus | null>(null);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    backend.secContact().then(setSt).catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
  }, []);
  const save = async (contact: string | null) => {
    setBusy(true);
    setErr("");
    try {
      setSt(await backend.setSecContact(contact));
      setDraft("");
      setEditing(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const showInput = st && st.source !== "env" && (st.source === "none" || editing);
  return (
    <GlassCard>
      <h3 className="mb-1 font-semibold">SEC 官方资料访问（选填）</h3>
      <p className="mb-3 text-xs text-muted-foreground">
        用途：为投研查询美国证监会（SEC）的公司申报和财务资料提供访问联系标识，填写英文姓名和邮箱。
        此设置不改变行情报价、涨跌幅、K线或行情来源，也不控制行情增强开关；仅查询基础行情和资讯时无需填写。
        配置保存在本机，访问 SEC 时会随请求发送给 SEC；不是 API 密钥，也不能保证当前网络可访问 SEC。
      </p>
      {err && <p role="alert" className="mb-2 text-xs text-destructive">{err}</p>}
      {st?.source === "env" && (
        <p className="text-xs">
          已由环境变量 BBTRADING_SEC_CONTACT 指定：<span className="font-mono">{st.masked}</span>
          {!st.valid && <span className="text-destructive">（格式不对，应为「英文姓名 邮箱」，SEC 会拒绝）</span>}
        </p>
      )}
      {st?.source === "saved" && !editing && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span>已填：<span className="font-mono">{st.masked}</span></span>
          <button disabled={busy} onClick={() => { setEditing(true); setErr(""); }} className={BUTTON}>修改</button>
          <button disabled={busy} onClick={() => void save(null)} className={BUTTON}>
            {busy && <LoaderCircle className="h-3 w-3 animate-spin" />}清除
          </button>
        </div>
      )}
      {showInput && (
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) void save(draft); }}>
          <input className={`${INPUT} min-w-[16rem] flex-1`} value={draft} onChange={(e) => setDraft(e.target.value)} disabled={busy}
            placeholder="英文姓名 邮箱，例如 Zhang San zhangsan@example.com" aria-label="SEC 联系方式（英文姓名和邮箱）"
            autoComplete="off" spellCheck={false} maxLength={200} />
          <button type="submit" disabled={busy || !draft.trim()} className={BUTTON}>
            {busy && <LoaderCircle className="h-3 w-3 animate-spin" />}保存
          </button>
          {editing && <button type="button" disabled={busy} onClick={() => { setEditing(false); setDraft(""); setErr(""); }} className={BUTTON}>取消</button>}
        </form>
      )}
    </GlassCard>
  );
}
