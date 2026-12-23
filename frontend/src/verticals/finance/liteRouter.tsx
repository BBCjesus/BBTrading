import { createBrowserRouter, Navigate } from "react-router-dom";
import { RouteErrorPage } from "../../core/components/RouteErrorPage";
import { LiteLayout } from "@/components/layout/LiteLayout";
import { MarketBoard } from "@/components/MarketBoard";
import { WatchBoard } from "@/components/WatchBoard";

export const router = createBrowserRouter([
  {
    element: <LiteLayout />,
    errorElement: <RouteErrorPage />,
    hydrateFallbackElement: <p role="status" className="p-6 text-sm text-muted-foreground">正在打开 BBTrading…</p>,
    children: [
      { path: "/", element: <><h1 className="sr-only">行情</h1><MarketBoard /><WatchBoard /></> },
      { path: "/news", lazy: async () => ({ Component: (await import("@/pages/News")).News }) },
      { path: "/investment", lazy: async () => ({ Component: (await import("@/pages/DecisionWorkspace")).DecisionWorkspace }) },
      { path: "/accounts", lazy: async () => ({ Component: (await import("@/pages/Accounts")).Accounts }) },
      { path: "/settings", element: <Navigate replace to="/settings/data" /> },
      ...["/settings/data", "/settings/ai", "/settings/sources", "/settings/help", "/settings/about"].map(path => ({ path, lazy: async () => ({ Component: (await import("@/pages/SettingsHome")).SettingsHome }) })),
      { path: "/investment/ai", element: <Navigate replace to="/settings/ai?type=investment" /> },
      { path: "/news/ai", element: <Navigate replace to="/settings/ai?type=newspaper" /> },
      { path: "/about", lazy: async () => ({ Component: (await import("@/pages/About")).About }) },
      { path: "*", element: <Navigate replace to="/" /> },
    ],
  },
]);
