/** BBTrading releases are applied locally; this endpoint never contacts a release service. */
import { productVersion } from "./version.ts";
import { ServiceError } from "./service.ts";
export interface UpdateDeps {
  repoRoot: string; dataRoot: string; env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch; now?: () => number; current?: string;
}
export interface UpdateView {
  current: string; install: "source" | "portable"; enabled: boolean; env_disabled: boolean;
  skip_version: string | null; checked_at: string | null; latest: null;
  error: string | null; update_available: boolean;
}
export async function updateStatus(d: UpdateDeps, _opts: { force?: boolean } = {}): Promise<UpdateView> {
  return { current: d.current ?? productVersion(), install: "source", enabled: false,
    env_disabled: true, skip_version: null, checked_at: null, latest: null,
    error: null, update_available: false };
}
export async function updateAction(d: UpdateDeps, body: Record<string, unknown>): Promise<UpdateView> {
  if (!["disable", "check"].includes(String(body.action))) {
    throw new ServiceError("local_release_only", "BBTrading 由本机受审发布更新，不启用在线升级");
  }
  return updateStatus(d);
}
