import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Navigate, Outlet } from "react-router-dom";
import { backend } from "./backend";

type Features = { personalAccounts: boolean; status: "loading" | "ready" | "error" };
const FeatureContext = createContext<Features>({ personalAccounts: false, status: "loading" });

export function InstanceFeaturesProvider({ children }: { children: ReactNode }) {
  const [features, setFeatures] = useState<Features>({ personalAccounts: false, status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    void backend.features(controller.signal).then(value => {
      if (!controller.signal.aborted) setFeatures({ personalAccounts: value.personalAccounts === true, status: "ready" });
    }).catch(() => {
      if (!controller.signal.aborted) setFeatures({ personalAccounts: false, status: "error" });
    });
    return () => controller.abort();
  }, []);
  return <FeatureContext.Provider value={features}>{children}</FeatureContext.Provider>;
}

export const useInstanceFeatures = () => useContext(FeatureContext);

export function PersonalAccountsGate() {
  const features = useInstanceFeatures();
  if (features.status === "loading") return <p role="status" className="p-4 text-sm text-muted-foreground">正在打开页面…</p>;
  if (features.status === "error") return <p role="alert" className="p-4 text-sm text-muted-foreground">暂时无法读取功能设置，请刷新页面重试。</p>;
  return features.personalAccounts ? <Outlet /> : <Navigate to="/" replace />;
}
