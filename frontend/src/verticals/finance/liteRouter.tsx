import { AiPageProvider } from "../../core/ai/pageContext";
import { createBrowserRouter, Navigate } from "react-router-dom";
import { RouteErrorPage } from "../../core/components/RouteErrorPage";
import { LiteLayout } from "@/components/layout/LiteLayout";
import { MarketBoard } from "@/components/MarketBoard";
import { WatchBoard } from "@/components/WatchBoard";
import { InstanceFeaturesProvider, PersonalAccountsGate } from "@/lib/instanceFeatures";

export const router = createBrowserRouter([
  {
    element: <InstanceFeaturesProvider><LiteLayout /></InstanceFeaturesProvider>,
    errorElement: <RouteErrorPage />,
    hydrateFallbackElement: <p role="status" className="p-6 text-sm text-muted-foreground">正在打开 BBTrading…</p>,
    children: [
      { path: "/", element: <><h1 className="sr-only">行情</h1><MarketBoard /><WatchBoard /></> },
      { path: "/news", lazy: async () => ({ Component: (await import("@/pages/News")).News }) },
      { path: "/investment", lazy: async () => ({ Component: (await import("@/pages/DecisionWorkspace")).DecisionWorkspace }) },
      { path: "/accounts", element: <PersonalAccountsGate />, children: [
        { index: true, lazy: async () => ({ Component: (await import("@/pages/Accounts")).Accounts }) },
      ] },
      { path: "/settings", element: <Navigate replace to="/settings/ai" /> },
      { path: "/settings/ai", lazy: async () => {
        const { AiSettingsPage } = await import("@/pages/Settings");
        return { Component: () => <AiPageProvider><AiSettingsPage /></AiPageProvider> };
      } },
      { path: "/investment/ai", element: <Navigate replace to="/settings/ai?type=investment" /> },
      { path: "/news/ai", element: <Navigate replace to="/settings/ai?type=newspaper" /> },
      { path: "/about", lazy: async () => ({ Component: (await import("@/pages/About")).About }) },
      { path: "*", element: <Navigate replace to="/" /> },
    ],
  },
]);
