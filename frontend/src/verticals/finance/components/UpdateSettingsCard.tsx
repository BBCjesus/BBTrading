import { useEffect, useState } from "react";
import { GlassCard } from "@/components/ui/GlassCard";
import { backend } from "@/lib/backend";

export function UpdateSettingsCard() {
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    backend.product().then(info => { if (active) setVersion(info.version); }).catch(() => {});
    return () => { active = false; };
  }, []);
  return <GlassCard><h3 className="mb-1 font-semibold">BBTrading 版本</h3>
    <p className="text-xs text-muted-foreground">当前版本：{version ?? "读取中"}。更新通过本机发布流程完成。</p>
  </GlassCard>;
}
