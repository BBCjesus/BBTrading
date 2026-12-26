import { useEffect, useRef, useState } from "react";
import { backend } from "@/lib/backend";

type Choice = { id: string; name: string; isDefault: boolean };

export function CodexModelSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [models, setModels] = useState<Choice[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const current = useRef({ value, onChange }); current.current = { value, onChange };
  const mounted = useRef(false);
  async function refresh() {
    setBusy(true); setError("");
    try {
      const result = await backend.codexModels();
      if (!mounted.current) return;
      setModels(result.models);
      if (!current.current.value) {
        const first = result.models.find(model => model.isDefault) ?? result.models[0];
        if (first) current.current.onChange(first.id);
      }
    } catch (reason) { if (mounted.current) setError(reason instanceof Error ? reason.message : "模型查询失败，请重试。"); }
    finally { if (mounted.current) setBusy(false); }
  }
  useEffect(() => { mounted.current = true; void refresh(); return () => { mounted.current = false; }; }, []);
  const missing = value && !models.some(model => model.id === value);
  return <div className="max-w-sm space-y-2 text-xs"><label className="block space-y-1"><span>Codex 模型</span>
    <select className="w-full rounded-lg border border-border bg-background/60 px-3 py-2 text-sm" value={value} disabled={busy || !models.length} onChange={event => onChange(event.target.value)}>
      {!value && <option value="">{busy ? "正在查询模型…" : "请选择模型"}</option>}
      {missing && <option value={value}>{value}（当前选择，待确认可用）</option>}
      {models.map(model => <option key={model.id} value={model.id}>{model.name}</option>)}
    </select></label>
    <button type="button" className="text-primary disabled:opacity-50" disabled={busy} onClick={() => void refresh()}>{busy ? "正在查询…" : "刷新模型"}</button>
    {error ? <p role="alert" className="text-destructive">{error}</p> : <p className="text-muted-foreground">模型列表由本机 Codex 查询，查询不会发起模型生成。</p>}
    {!!missing && !busy && !!models.length && <p className="text-muted-foreground">当前选择未出现在此次查询结果中，已保留原配置，请确认账号权限后选择模型。</p>}
  </div>;
}
