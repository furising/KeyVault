import { useState, useEffect, useCallback } from "react";

export type Breakpoint = "mobile" | "tablet" | "desktop";
export type MobileView = "list" | "detail";

/** 响应式布局 hook - 管理多断点视图切换状态 */
export function useResponsive() {
  const [breakpoint, setBreakpoint] = useState<Breakpoint>("desktop");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mobileView, setMobileView] = useState<MobileView>("list");

  useEffect(() => {
    const mobileMq = window.matchMedia("(max-width: 639px)");
    const tabletMq = window.matchMedia(
      "(min-width: 640px) and (max-width: 1023px)",
    );

    const update = () => {
      if (mobileMq.matches) setBreakpoint("mobile");
      else if (tabletMq.matches) setBreakpoint("tablet");
      else setBreakpoint("desktop");
    };

    update();
    mobileMq.addEventListener("change", update);
    tabletMq.addEventListener("change", update);
    return () => {
      mobileMq.removeEventListener("change", update);
      tabletMq.removeEventListener("change", update);
    };
  }, []);

  // 切换到桌面端时重置移动端状态
  useEffect(() => {
    if (breakpoint === "desktop") {
      setSidebarOpen(false);
      setMobileView("list");
    }
  }, [breakpoint]);

  const openSidebar = useCallback(() => setSidebarOpen(true), []);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);
  const showDetail = useCallback(() => setMobileView("detail"), []);
  const hideDetail = useCallback(() => setMobileView("list"), []);

  return {
    breakpoint,
    isMobile: breakpoint === "mobile",
    isTablet: breakpoint === "tablet",
    sidebarOpen,
    mobileView,
    openSidebar,
    closeSidebar,
    showDetail,
    hideDetail,
  };
}
