/**
 * 新版提示(后端 GET/POST /update)。后端每天去 GitHub 查一次最新正式发布(没查成隔一小时再试);
 * 这里只负责把「有新版」说成人话:免安装包和源码安装的升级做法不一样。
 */
export interface UpdateInfo {
  current: string;
  install: "portable" | "source";
  enabled: boolean;
  env_disabled: boolean;
  skip_version: string | null;
  checked_at: string | null;
  latest: { version: string; url: string; published_at: string | null } | null;
  error: string | null;
  update_available: boolean;
}

export type UpdateActionName = "disable" | "enable" | "skip" | "check";

/** 顶部提示条和设置页各拿一份状态:任一边改了开关就广播新状态,另一边跟着变,不用刷新页面 */
export const UPDATE_CHANGED = "vr:update-changed";
export function announceUpdate(u: UpdateInfo): UpdateInfo {
  window.dispatchEvent(new CustomEvent<UpdateInfo>(UPDATE_CHANGED, { detail: u }));
  return u;
}
export function onUpdateChanged(fn: (u: UpdateInfo) => void): () => void {
  const h = (e: Event) => fn((e as CustomEvent<UpdateInfo>).detail);
  window.addEventListener(UPDATE_CHANGED, h);
  return () => window.removeEventListener(UPDATE_CHANGED, h);
}

/** Release changes use the local protected deployment flow. */
export function upgradeSteps(_install: UpdateInfo["install"]): string {
  return "通过本机受审发布更新，正式数据与配置独立保留。";
}
export function updateStatusText(_info: UpdateInfo): string {
  return "本机发布管理，不进行在线更新查询。";
}
