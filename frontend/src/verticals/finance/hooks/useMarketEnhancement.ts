import { useSyncExternalStore } from "react";
import { storageGet, storageSet } from "@/lib/storage";
import { MARKET_ENHANCEMENT_KEY } from "@/lib/marketAccess";

const eventName = "bb-market-enhancement-change";
export const marketEnhancementEnabled = () => storageGet(MARKET_ENHANCEMENT_KEY) === "true";
function subscribe(notify: () => void) {
  const changed = (event: StorageEvent) => { if (!event.key || event.key === MARKET_ENHANCEMENT_KEY) notify(); };
  window.addEventListener(eventName, notify);
  window.addEventListener("storage", changed);
  return () => { window.removeEventListener(eventName, notify); window.removeEventListener("storage", changed); };
}
export function useMarketEnhancement() {
  return useSyncExternalStore(subscribe, marketEnhancementEnabled, () => false);
}
export function setMarketEnhancement(enabled: boolean) {
  storageSet(MARKET_ENHANCEMENT_KEY, String(enabled));
  window.dispatchEvent(new Event(eventName));
}
