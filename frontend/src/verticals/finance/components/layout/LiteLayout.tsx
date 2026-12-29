import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigation } from "react-router-dom";
import { CandlestickChart, Menu, Microscope, Moon, Newspaper, Settings, Sun, X } from "lucide-react";
import { useDarkMode } from "@/hooks/useDarkMode";
import { cn } from "@/lib/utils";
import { storageGet, storageSet } from "@/lib/storage";
import { NewsCapture } from "@/components/NewsCapture";

const pages = [
  { to: "/", label: "行情", icon: CandlestickChart },
  { to: "/news", label: "资讯", icon: Newspaper },
  { to: "/investment", label: "投研", icon: Microscope },
];

export function LiteLayout() {
  const { pathname, search } = useLocation();
  const navigation = useNavigation();
  const { dark, toggle } = useDarkMode();
  const sidebarRef = useRef<HTMLElement | null>(null);
  const menuRef = useRef<HTMLButtonElement | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const [mobile, setMobile] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [bookmarkHint, setBookmarkHint] = useState(() => storageGet("bb-public-bookmark-hint:v1") !== "dismissed");
  const closeMobileNav = () => {
    setMobileOpen(false);
    // The opener is inert until React commits the closed state.
    requestAnimationFrame(() => menuRef.current?.focus());
  };
  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const update = () => {
      setMobile(query.matches);
      setMobileOpen(false);
      if (query.matches && sidebarRef.current?.contains(document.activeElement)) {
        requestAnimationFrame(() => menuRef.current?.focus());
      }
    };
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => { setMobileOpen(false); }, [pathname]);
  useEffect(() => {
    if (!mobileOpen || !mobile) return;
    sidebarRef.current?.querySelector<HTMLElement>("a,button")?.focus();
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); closeMobileNav(); }
      if (event.key !== "Tab") return;
      const items = [...(sidebarRef.current?.querySelectorAll<HTMLElement>("a,button:not(:disabled)") ?? [])];
      const first = items[0], last = items.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", keyboard);
    return () => document.removeEventListener("keydown", keyboard);
  }, [mobile, mobileOpen]);
  const title = pathname.startsWith("/settings") ? "设置" : pathname.startsWith("/investment/") ? "投研" : pathname.startsWith("/news/") ? "资讯" : pages.find(page => page.to === pathname)?.label ?? "关于 BBTrading";

  return <>
    <a className="workspace-skip" href="#workspace-main" onClick={event => {
      event.preventDefault();
      mainRef.current?.focus();
    }}>跳到内容</a>
    <div className="flex h-dvh overflow-hidden">
      {mobile && mobileOpen && <button className="fixed inset-0 z-40 bg-black/60" tabIndex={-1}
        aria-label="关闭导航遮罩" onClick={closeMobileNav} />}
      <aside ref={sidebarRef} aria-label="产品侧栏" className={cn(
        "workspace-sidebar z-50 flex shrink-0 flex-col",
        mobile ? (mobileOpen ? "fixed inset-y-0 left-0 w-44" : "hidden") : "w-36",
      )}>
        <div className="relative flex items-center border-b border-border px-2.5 py-3">
          <Link to="/" aria-label="BBTrading 行情" className="flex items-center gap-1.5">
            {dark
              ? <img src="/bb-mark-white.png" alt="" className="h-8 w-8 shrink-0 object-contain" />
              : <span aria-hidden="true" className="h-8 w-8 shrink-0 rounded-md bg-white bg-[url('/bb-flower-logo.png')] bg-[length:56px_56px] bg-center bg-no-repeat" />}
            <span className="workspace-brand whitespace-nowrap text-[13px] font-semibold">BB<span className="text-primary">Trading</span></span>
          </Link>
          {mobile && <button className="absolute right-2 top-2" aria-label="关闭导航" onClick={closeMobileNav}><X className="h-4 w-4" /></button>}
        </div>
        <nav aria-label="主导航" className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 py-2">
          {pages.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to !== "/settings"} aria-label={label}
            onClick={() => {
              if (!mobile) return;
              setMobileOpen(false);
              requestAnimationFrame(() => mainRef.current?.focus());
            }}
            className="workspace-nav-link flex items-center gap-2.5 px-2.5 py-1.5 text-[13px] hover:bg-muted/50">
            <Icon className="h-4 w-4 shrink-0" />{label}
          </NavLink>)}
        </nav>
        <div className="shrink-0 border-t border-border p-2">
          <NavLink to="/settings" aria-label="设置"
            className="workspace-nav-link flex items-center gap-2.5 px-2.5 py-1.5 text-[13px] hover:bg-muted/50">
            <Settings className="h-4 w-4 shrink-0" />设置
          </NavLink>
        </div>
      </aside>
      <div inert={mobile && mobileOpen} className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="workspace-topbar flex h-11 shrink-0 items-center justify-between gap-3 px-4 md:px-5">
          <div className="flex items-center gap-2 text-sm">
            <button ref={menuRef} aria-label="打开导航" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)} className="p-1 md:hidden">
              <Menu className="h-4 w-4" />
            </button>
            <strong>{title}</strong>
          </div>
          <div className="flex items-center gap-2 text-muted-foreground">
            <Link to="/about" className="text-xs hover:text-primary">关于 BBTrading</Link>
            <button onClick={toggle} className="rounded p-1.5 hover:bg-muted" aria-label={dark ? "切换为浅色" : "切换为深色"}>
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>
        <main ref={mainRef} id="workspace-main" tabIndex={-1} className="min-h-0 flex-1 overflow-auto">
          <div className="workspace-content" aria-busy={navigation.state !== "idle"}>
            {navigation.state !== "idle" && <p role="status" className="mb-3 text-sm text-muted-foreground">正在打开页面…</p>}
            {bookmarkHint && <aside aria-label="首次使用提示" className="mb-3 flex flex-wrap items-center gap-3 rounded border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
              <p className="flex-1">建议将本页加入浏览器收藏夹（Windows 按 Ctrl+D），方便下次访问。下次使用前，请先双击启动程序。</p>
              <button type="button" className="shrink-0 text-primary" onClick={() => { storageSet("bb-public-bookmark-hint:v1", "dismissed"); setBookmarkHint(false); }}>知道了</button>
            </aside>}
            <NewsCapture contextMenuOnly className="" source={pathname === '/news'
              ? new URLSearchParams(search).get('section') === 'ai-search' ? '资讯搜索摘录' : '投研资讯摘录'
              : '页面摘录'}>
              <Outlet />
            </NewsCapture>
          </div>
        </main>
      </div>
    </div>
  </>;
}
