import { useEffect, useState, useCallback, useRef } from "react";
import { Plus, KeyRound, Menu, ArrowLeft, Pencil, Trash2, EyeOff, Search, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { useToast } from "@/hooks/use-toast";
import { useGroupStore } from "@/stores/groupStore";
import { usePasswordStore } from "@/stores/passwordStore";
import { useAuthStore } from "@/stores/authStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useSearch } from "@/hooks/useSearch";
import { useResponsive } from "@/hooks/useResponsive";
import { useSwipeGesture } from "@/hooks/useSwipeGesture";
import { useVirtualizer } from "@tanstack/react-virtual";
import { backupApi, type CreatePasswordInput, type PasswordEntry } from "@/lib/api";
import AppSidebar from "@/components/AppSidebar";
import PasswordCard from "@/components/PasswordCard";
import PasswordDetail from "@/components/PasswordDetail";
import PasswordForm from "@/components/PasswordForm";
import ImportPasswordDialog from "@/components/ImportPasswordDialog";
import SearchBar from "@/components/SearchBar";
import SwipeableRow from "@/components/SwipeableRow";
import { cn, describeError } from "@/lib/utils";
import { IS_DESKTOP } from "@/lib/platform";
import { getCurrentWindow } from "@tauri-apps/api/window";

/** 预定义的图标颜色 */
const ICON_COLORS = [
  "bg-red-500",
  "bg-blue-500",
  "bg-green-600",
  "bg-purple-500",
  "bg-orange-500",
  "bg-cyan-500",
  "bg-pink-500",
  "bg-indigo-500",
  "bg-teal-500",
  "bg-amber-500",
];
function getColorByName(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return ICON_COLORS[Math.abs(hash) % ICON_COLORS.length];
}

/**
 * 私密模式徽标：内嵌在标题栏中，替代原来会推动页面的独立提示条。
 * 不显示时返回 null，不占据任何布局空间，因此开关切换不会改变标题栏高度。
 */
function PrivateModeBadge({ visible, hotkey, onClick }: { visible: boolean; hotkey: string; onClick: () => void }) {
  if (!visible) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      title={`关闭私密模式 (${hotkey})`}
      aria-label="关闭私密模式"
      className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 text-[11px] font-medium text-amber-600 transition-colors hover:bg-amber-500/20 dark:text-amber-400"
    >
      <EyeOff className="h-3 w-3" />
      私密
    </button>
  );
}

/** 密码库主页面 - 三栏布局（响应式） */
export default function VaultPage() {
  const { toast } = useToast();
  const { activeFilter, showPrivate, groups, loadGroups, togglePrivate } = useGroupStore();
  const { togglePrivateHotkey, autoLockTimeout, loadSettings } = useSettingsStore();
  const {
    passwords,
    selected,
    loading,
    error,
    searchKeyword,
    loadPasswords,
    selectPassword,
    setSearch,
    createPassword,
    updatePassword,
    deletePassword,
    refreshSelected,
  } = usePasswordStore();
  const { lock } = useAuthStore();
  const { isMobile, isTablet, sidebarOpen, mobileView, openSidebar, closeSidebar, showDetail, hideDetail } =
    useResponsive();

  const debouncedSearch = useSearch(searchKeyword, 300);

  const [formOpen, setFormOpen] = useState(false);
  /** 每次打开表单时递增，用 key 让 PasswordForm 重新挂载以重置内部状态 */
  const [formKey, setFormKey] = useState(0);
  const [editEntry, setEditEntry] = useState<PasswordEntry | null>(null);
  /** 待确认删除的条目（保存整条，避免搜索/筛选后找不到名称） */
  const [deleteTarget, setDeleteTarget] = useState<PasswordEntry | null>(null);
  const [importData, setImportData] = useState<unknown>(null);
  /** 移动端顶部搜索态 */
  const [searchOpen, setSearchOpen] = useState(false);
  /** 当前左滑展开的行，同一时刻只允许一行展开 */
  const [openSwipeId, setOpenSwipeId] = useState<number | null>(null);

  const isPendingSearch = searchKeyword !== debouncedSearch;
  const isCompactLayout = isMobile || isTablet;

  // 虚拟列表 ref
  const listParentRef = useRef<HTMLDivElement>(null);

  const getListTitle = () => {
    if (activeFilter === "all") return "全部密码";
    if (activeFilter === "ungrouped") {
      const { ungroupedName } = useGroupStore.getState();
      return ungroupedName;
    }
    const group = groups.find((g) => g.id === activeFilter);
    return group?.name || "密码";
  };

  useEffect(() => {
    loadGroups();
    loadSettings();
  }, [loadGroups, loadSettings]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F5") {
        e.preventDefault();
        lock();
      }
      // Escape 关闭详情/抽屉
      if (e.key === "Escape") {
        if (isMobile && mobileView === "detail") {
          hideDetail();
          return;
        }
        if (sidebarOpen) {
          closeSidebar();
          return;
        }
      }
      const parts = togglePrivateHotkey.split("+").map((s) => s.trim().toLowerCase());
      const key = parts[parts.length - 1];
      const needCtrl = parts.includes("ctrl");
      const needShift = parts.includes("shift");
      const needAlt = parts.includes("alt");
      const needMeta = parts.includes("meta") || parts.includes("cmd");

      if (
        e.key.toLowerCase() === key.toLowerCase() &&
        e.ctrlKey === needCtrl &&
        e.shiftKey === needShift &&
        e.altKey === needAlt &&
        e.metaKey === needMeta
      ) {
        e.preventDefault();
        togglePrivate();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [lock, togglePrivate, togglePrivateHotkey, isMobile, mobileView, hideDetail, sidebarOpen, closeSidebar]);

  useEffect(() => {
    let lockTimer: ReturnType<typeof setTimeout> | null = null;

    const clearTimer = () => {
      if (lockTimer !== null) {
        clearTimeout(lockTimer);
        lockTimer = null;
      }
    };

    /** 切后台或失去焦点：重新开始倒计时（先清除旧计时，避免叠加） */
    const startTimer = () => {
      clearTimer();
      if (autoLockTimeout === -1) return; // 用户关闭了自动锁定
      if (autoLockTimeout === 0) {
        lock();
        return;
      }
      lockTimer = setTimeout(() => {
        lockTimer = null;
        lock();
      }, autoLockTimeout * 1000);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") startTimer();
      else clearTimer();
    };
    const handleBlur = () => startTimer();
    const handleFocus = () => clearTimer();

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("focus", handleFocus);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("focus", handleFocus);
      clearTimer();
    };
  }, [lock, autoLockTimeout]);

  useEffect(() => {
    setOpenSwipeId(null);
    loadPasswords(activeFilter, debouncedSearch, showPrivate);
    selectPassword(null);
    if (isMobile) {
      hideDetail();
    }
  }, [activeFilter, debouncedSearch, showPrivate, loadPasswords]);

  useEffect(() => {
    setSearch("");
    setSearchOpen(false);
    setOpenSwipeId(null);
  }, [activeFilter]);

  useEffect(() => {
    loadGroups();
    if (!showPrivate && selected?.group_id) {
      const group = groups.find((g) => g.id === selected.group_id);
      if (group?.is_private) {
        selectPassword(null);
      }
    }
  }, [showPrivate, loadGroups]);

  /** 操作成功后的提示：若列表刷新失败，明确告知用户而不是假装一切正常 */
  const showResultToast = useCallback(
    (title: string, detail?: string) => {
      if (usePasswordStore.getState().error) {
        toast({ title, description: "操作已完成，但列表刷新失败，请点击列表中的「重试」" });
      } else {
        toast({ title, description: detail });
      }
    },
    [toast],
  );

  const handleCreate = useCallback(
    async (input: CreatePasswordInput): Promise<boolean> => {
      try {
        await createPassword(input);
        await loadPasswords(activeFilter, debouncedSearch, showPrivate);
        await loadGroups();
        showResultToast("添加成功");
        return true;
      } catch (e) {
        toast({ title: "添加失败", description: describeError(e), variant: "destructive" });
        return false; // 保留表单内容，方便直接重试
      }
    },
    [createPassword, loadPasswords, loadGroups, activeFilter, debouncedSearch, showPrivate, showResultToast],
  );

  const handleUpdate = useCallback(
    async (input: CreatePasswordInput): Promise<boolean> => {
      if (!editEntry) return false;
      try {
        await updatePassword(editEntry.id, input);
        await loadPasswords(activeFilter, debouncedSearch, showPrivate);
        await loadGroups();
        await refreshSelected(editEntry.id);
        showResultToast("更新成功");
        setEditEntry(null);
        return true;
      } catch (e) {
        toast({ title: "更新失败", description: describeError(e), variant: "destructive" });
        return false;
      }
    },
    [
      editEntry,
      updatePassword,
      loadPasswords,
      loadGroups,
      refreshSelected,
      activeFilter,
      debouncedSearch,
      showPrivate,
      showResultToast,
    ],
  );

  /** 点击展开行以外的任意区域（其它行、标题栏、空白区等）时收起左滑删除按钮 */
  const handleRootPointerDownCapture = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const rowEl = (e.target as HTMLElement).closest("[data-swipe-row-id]");
      const rowId = rowEl ? Number(rowEl.getAttribute("data-swipe-row-id")) : null;
      if (rowId !== openSwipeId) {
        setOpenSwipeId(null);
      }
    },
    [openSwipeId],
  );

  const handleDelete = useCallback((entry: PasswordEntry) => {
    setOpenSwipeId(null);
    setDeleteTarget(entry);
  }, []);

  const confirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    try {
      await deletePassword(deleteTarget.id);
      await loadPasswords(activeFilter, debouncedSearch, showPrivate);
      await loadGroups();
      if (isCompactLayout && mobileView === "detail") hideDetail();
      showResultToast("已删除", `「${deleteTarget.app_name}」已移除`);
    } catch (e) {
      toast({ title: "删除失败", description: describeError(e), variant: "destructive" });
    }
    setDeleteTarget(null);
  }, [
    deleteTarget,
    deletePassword,
    loadPasswords,
    loadGroups,
    activeFilter,
    debouncedSearch,
    showPrivate,
    isCompactLayout,
    mobileView,
    hideDetail,
    showResultToast,
  ]);

  const handleExport = useCallback(async () => {
    try {
      const data = await backupApi.export();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const filename = `keyvault-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: "导出成功", description: `已保存为: ${filename}\n文件已下载到您的默认下载目录` });
    } catch (e) {
      toast({ title: "导出失败", description: describeError(e), variant: "destructive" });
    }
  }, [toast]);

  const handleImport = useCallback(async () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json";
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        setImportData(data);
      } catch (e) {
        toast({ title: "导入失败", description: describeError(e), variant: "destructive" });
      }
    };
    input.click();
  }, [toast]);

  const handleImportConfirm = useCallback(
    async (password: string) => {
      if (!importData) return;
      try {
        const result = await backupApi.import(importData, password);
        await loadPasswords(activeFilter, debouncedSearch, showPrivate);
        await loadGroups();
        toast({ title: "导入完成", description: `导入 ${result.imported} 条，跳过 ${result.skipped} 条` });
        setImportData(null);
      } catch (e) {
        toast({ title: "导入失败", description: describeError(e), variant: "destructive" });
        throw e; // 让弹窗内也展示错误，保留输入便于重试
      }
    },
    [importData, loadPasswords, loadGroups, activeFilter, debouncedSearch, showPrivate, toast],
  );

  const openEdit = useCallback((entry: PasswordEntry) => {
    setEditEntry(entry);
    setFormKey((k) => k + 1);
    setFormOpen(true);
  }, []);

  const openCreate = useCallback(() => {
    setEditEntry(null);
    setFormKey((k) => k + 1);
    setFormOpen(true);
  }, []);

  const handleSelectPassword = useCallback(
    (pw: PasswordEntry) => {
      selectPassword(pw);
      if (isMobile || isTablet) {
        showDetail();
      }
    },
    [selectPassword, isMobile, isTablet, showDetail],
  );

  const handleSidebarFilterChange = useCallback(() => {
    if (isMobile || isTablet) {
      closeSidebar();
    }
  }, [isMobile, isTablet, closeSidebar]);

  // 手势：右滑返回
  const swipeBackGesture = useSwipeGesture("right", {
    threshold: 80,
    onSwipe: hideDetail,
  });

  // 手势：左滑关闭抽屉
  const swipeCloseDrawerGesture = useSwipeGesture("left", {
    threshold: 60,
    onSwipe: closeSidebar,
  });

  // 虚拟列表
  const virtualizer = useVirtualizer({
    count: passwords.length,
    getScrollElement: () => listParentRef.current,
    estimateSize: () => 64,
    overscan: 5,
  });

  /** 列表空态：加载失败 / 无搜索结果 / 无记录，各自给出明确出路 */
  const renderEmptyState = () => {
    if (error) {
      return (
        <div className="flex flex-col items-center justify-center px-8 py-20 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-destructive/10">
            <RefreshCw className="h-5 w-5 text-destructive" />
          </div>
          <p className="text-sm font-medium">列表加载失败</p>
          <p className="mt-1 max-w-[280px] break-words text-xs leading-relaxed text-muted-foreground">{error}</p>
          <Button
            variant="outline"
            size="sm"
            className="mt-4 h-10 gap-1.5 rounded-lg px-4"
            onClick={() => loadPasswords(activeFilter, debouncedSearch, showPrivate)}
          >
            <RefreshCw className="h-3.5 w-3.5" /> 重试
          </Button>
        </div>
      );
    }
    if (searchKeyword.trim()) {
      return (
        <div className="flex flex-col items-center justify-center px-8 py-20 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-muted">
            <Search className="h-5 w-5 text-muted-foreground/50" />
          </div>
          <p className="text-sm text-muted-foreground">没有找到「{searchKeyword.trim()}」相关的密码</p>
          <Button variant="outline" size="sm" className="mt-4 h-10 rounded-lg px-4" onClick={() => setSearch("")}>
            清除搜索
          </Button>
        </div>
      );
    }
    return (
      <div className="flex flex-col items-center justify-center px-8 py-20 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-muted">
          <KeyRound className="h-5 w-5 text-muted-foreground/50" />
        </div>
        <p className="text-sm text-muted-foreground">暂无密码记录</p>
        <p className="mt-1 text-xs text-muted-foreground/60">点击「+」创建第一条密码</p>
      </div>
    );
  };

  return (
    <div className="flex h-screen flex-col bg-card" onPointerDownCapture={handleRootPointerDownCapture}>
      {/* 标题栏拖拽区域：桌面平台始终需要（含缩窗后的 compact 布局），用于避开窗口控制按钮；移动端用系统状态栏安全区 */}
      {IS_DESKTOP && (
        <div
          className="h-7 w-full shrink-0 border-b border-border/60"
          data-tauri-drag-region
          onMouseDown={() => getCurrentWindow().startDragging()}
        />
      )}
      {isCompactLayout ? (
        /* ===== 移动端 / 平板端布局 ===== */
        <>
          {/* 顶部栏：列表 / 搜索 / 详情三态共用 56px 内容高度，图标与文字严格垂直居中 */}
          <header className="shrink-0 border-b border-border/60 bg-card pt-[env(safe-area-inset-top,0px)]">
            <div className="flex h-14 items-center gap-1 px-2">
              {mobileView === "list" ? (
                searchOpen ? (
                  <>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-10 w-10 shrink-0"
                      aria-label="退出搜索"
                      onClick={() => {
                        setSearchOpen(false);
                        setSearch("");
                        setOpenSwipeId(null);
                      }}
                    >
                      <ArrowLeft className="h-5 w-5" />
                    </Button>
                    <SearchBar
                      className="min-w-0 flex-1"
                      value={searchKeyword}
                      onChange={setSearch}
                      autoFocus
                      pending={isPendingSearch}
                      onBlur={(currentValue) => {
                        // 失焦且没有输入内容时，直接回到列表主页
                        if (!currentValue.trim()) {
                          setSearchOpen(false);
                          setOpenSwipeId(null);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          setSearchOpen(false);
                          setSearch("");
                          e.currentTarget.blur();
                        }
                      }}
                    />
                  </>
                ) : (
                  <>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-10 w-10 shrink-0"
                      aria-label="打开分组菜单"
                      onClick={openSidebar}
                    >
                      <Menu className="h-5 w-5" />
                    </Button>
                    <div className="flex min-w-0 flex-1 items-center gap-1.5 px-1">
                      <h1 className="min-w-0 truncate text-base font-semibold">{getListTitle()}</h1>
                      <PrivateModeBadge visible={showPrivate} hotkey={togglePrivateHotkey} onClick={togglePrivate} />
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-10 w-10 shrink-0"
                      aria-label="搜索密码"
                      onClick={() => {
                        setSearchOpen(true);
                        setOpenSwipeId(null);
                      }}
                    >
                      <Search className="h-5 w-5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-10 w-10 shrink-0"
                      aria-label="添加密码"
                      onClick={openCreate}
                    >
                      <Plus className="h-5 w-5" />
                    </Button>
                  </>
                )
              ) : (
                <>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-10 w-10 shrink-0"
                    aria-label="返回列表"
                    onClick={hideDetail}
                  >
                    <ArrowLeft className="h-5 w-5" />
                  </Button>
                  <div className="min-w-0 flex-1 truncate px-1 font-semibold">{selected?.app_name}</div>
                  {selected && (
                    <>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-10 w-10 shrink-0"
                        aria-label="编辑"
                        onClick={() => openEdit(selected)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-10 w-10 shrink-0 text-destructive"
                        aria-label="删除"
                        onClick={() => handleDelete(selected)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                </>
              )}
            </div>
          </header>

          {/* 内容区域：列表与详情通过 CSS transform 切换 */}
          <div className="relative flex-1 overflow-hidden">
            {/* 列表层 */}
            <div
              className={cn(
                "ease-ios absolute inset-0 transition-all duration-300",
                mobileView === "detail"
                  ? "pointer-events-none -translate-x-1/3 opacity-0"
                  : "translate-x-0 opacity-100",
              )}
            >
              <div
                ref={listParentRef}
                className="scrollbar-thin h-full overflow-y-auto"
                onScroll={() => {
                  if (openSwipeId !== null) setOpenSwipeId(null);
                }}
              >
                {loading ? (
                  <div className="flex flex-col items-center justify-center py-16">
                    <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                    <p className="mt-3 text-xs text-muted-foreground">加载中</p>
                  </div>
                ) : passwords.length === 0 ? (
                  renderEmptyState()
                ) : (
                  <div style={{ height: `${virtualizer.getTotalSize()}px`, width: "100%", position: "relative" }}>
                    {virtualizer.getVirtualItems().map((virtualRow) => {
                      const pw = passwords[virtualRow.index];
                      return (
                        <div
                          key={pw.id}
                          data-swipe-row-id={pw.id}
                          style={{
                            position: "absolute",
                            top: 0,
                            left: 0,
                            width: "100%",
                            height: `${virtualRow.size}px`,
                            transform: `translateY(${virtualRow.start}px)`,
                          }}
                        >
                          <SwipeableRow
                            open={openSwipeId === pw.id}
                            onOpenChange={(open) => setOpenSwipeId(open ? pw.id : null)}
                            onDelete={() => handleDelete(pw)}
                          >
                            <PasswordCard
                              entry={pw}
                              selected={selected?.id === pw.id}
                              onClick={() => handleSelectPassword(pw)}
                            />
                          </SwipeableRow>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* 详情层 */}
            <div
              className={cn(
                "ease-ios absolute inset-0 bg-background transition-all duration-300",
                mobileView === "detail" ? "translate-x-0" : "translate-x-full",
              )}
              {...(mobileView === "detail" ? swipeBackGesture.handlers : {})}
            >
              {selected ? (
                <PasswordDetail entry={selected} onEdit={openEdit} onDelete={handleDelete} />
              ) : (
                <div className="flex h-full flex-col items-center justify-center">
                  <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-muted/60">
                    <KeyRound className="h-7 w-7 text-muted-foreground/30" />
                  </div>
                  <p className="text-sm text-muted-foreground">选择一个密码查看详情</p>
                </div>
              )}
            </div>
          </div>

          {/* 侧边栏抽屉 */}
          <Sheet open={sidebarOpen} onOpenChange={(v) => !v && closeSidebar()}>
            <SheetContent
              side="left"
              className="flex w-[min(280px,80vw)] flex-col bg-sidebar p-0 [&>button]:hidden"
              {...swipeCloseDrawerGesture.handlers}
            >
              {/* 桌面无边框窗口：抽屉 inset-y-0 会盖住主体拖拽带，需单独预留 28px 避开红黄绿按钮。
                  背景用 bg-sidebar 与下方 AppSidebar 内容区同色，避免出现色差分界。 */}
              {IS_DESKTOP && (
                <div
                  className="h-7 w-full shrink-0 border-b border-sidebar-border bg-sidebar"
                  data-tauri-drag-region
                  onMouseDown={() => getCurrentWindow().startDragging()}
                />
              )}
              <div className="min-h-0 flex-1">
                <AppSidebar
                  compact
                  searchValue={searchKeyword}
                  onSearchChange={setSearch}
                  onFilterChange={handleSidebarFilterChange}
                  onExport={handleExport}
                  onImport={handleImport}
                  onLock={lock}
                />
              </div>
            </SheetContent>
          </Sheet>
        </>
      ) : (
        /* ===== 桌面端三列布局 ===== */
        <>
          {/* 统一顶部栏 */}
          <div className="flex shrink-0 items-center border-b border-border/60">
            <div className="flex w-56 items-center gap-2.5 border-r border-border/60 px-5 py-5">
              <img src="/icon.svg" alt="KeyVault" className="h-8 w-8 rounded-sm" />
              <span className="text-lg font-bold tracking-tight">KeyVault</span>
            </div>
            <div className="flex w-80 items-center justify-between border-r border-border/60 px-4 py-3 lg:w-[340px]">
              <div className="flex min-w-0 items-center gap-2">
                <h1 className="min-w-0 truncate text-base font-bold">{getListTitle()}</h1>
                <PrivateModeBadge visible={showPrivate} hotkey={togglePrivateHotkey} onClick={togglePrivate} />
              </div>
              <Button
                size="sm"
                className="h-8 gap-1.5 rounded-lg bg-foreground px-3 text-xs text-background hover:bg-foreground/90 dark:bg-foreground dark:text-background dark:hover:bg-foreground/80"
                onClick={openCreate}
              >
                <Plus className="h-3.5 w-3.5" /> 添加
              </Button>
            </div>
            <div className="flex flex-1 items-center justify-between px-5 py-3">
              {selected ? (
                <>
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={cn(
                        "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white",
                        getColorByName(selected.app_name),
                      )}
                    >
                      {selected.app_name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-bold leading-tight">{selected.app_name}</h2>
                      <p className="text-xs text-muted-foreground">
                        {groups.find((g) => g.id === selected.group_id)?.name || useGroupStore.getState().ungroupedName}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1.5 rounded-lg text-xs"
                      onClick={() => openEdit(selected)}
                    >
                      <Pencil className="h-3 w-3" /> 编辑
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1.5 rounded-lg border-destructive/30 text-xs text-destructive hover:bg-destructive hover:text-white"
                      onClick={() => handleDelete(selected)}
                    >
                      <Trash2 className="h-3 w-3" /> 删除
                    </Button>
                  </div>
                </>
              ) : (
                <div />
              )}
            </div>
          </div>

          {/* 主体内容 */}
          <div className="flex flex-1 overflow-hidden">
            <AppSidebar
              searchValue={searchKeyword}
              onSearchChange={setSearch}
              onExport={handleExport}
              onImport={handleImport}
              onLock={lock}
            />

            {/* 中间列表 */}
            <div className="flex w-80 flex-col border-r border-border/60 bg-card lg:w-[340px]">
              <div ref={listParentRef} className="scrollbar-thin flex-1 overflow-y-auto">
                {loading ? (
                  <div className="flex flex-col items-center justify-center py-16">
                    <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                    <p className="mt-3 text-xs text-muted-foreground">加载中</p>
                  </div>
                ) : passwords.length === 0 ? (
                  renderEmptyState()
                ) : (
                  <div style={{ height: `${virtualizer.getTotalSize()}px`, width: "100%", position: "relative" }}>
                    {virtualizer.getVirtualItems().map((virtualRow) => {
                      const pw = passwords[virtualRow.index];
                      return (
                        <div
                          key={pw.id}
                          style={{
                            position: "absolute",
                            top: 0,
                            left: 0,
                            width: "100%",
                            height: `${virtualRow.size}px`,
                            transform: `translateY(${virtualRow.start}px)`,
                          }}
                        >
                          <PasswordCard
                            entry={pw}
                            selected={selected?.id === pw.id}
                            onClick={() => handleSelectPassword(pw)}
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* 右侧详情 */}
            <div className="flex flex-1 flex-col bg-background">
              {selected ? (
                <PasswordDetail entry={selected} onEdit={openEdit} onDelete={handleDelete} />
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center">
                  <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-muted/60">
                    <KeyRound className="h-7 w-7 text-muted-foreground/30" />
                  </div>
                  <p className="text-sm text-muted-foreground">选择一个密码查看详情</p>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* 表单弹窗 */}
      <PasswordForm
        key={formKey}
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditEntry(null);
        }}
        onSubmit={editEntry ? handleUpdate : handleCreate}
        initialData={editEntry}
        defaultGroupId={typeof activeFilter === "number" ? activeFilter : null}
      />

      {/* 删除二次确认：移动端 Bottom Sheet，桌面端 Dialog */}
      {isCompactLayout ? (
        <Sheet open={deleteTarget !== null} onOpenChange={(v) => !v && setDeleteTarget(null)}>
          <SheetContent
            side="bottom"
            className="rounded-t-2xl px-5 pb-[calc(24px+env(safe-area-inset-bottom,0px))] pt-6"
          >
            <SheetHeader className="text-left">
              <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-destructive/10">
                <Trash2 className="h-5 w-5 text-destructive" />
              </div>
              <SheetTitle>确认删除</SheetTitle>
              <SheetDescription className="leading-relaxed">
                {deleteTarget
                  ? `确定要删除「${deleteTarget.app_name}」（${deleteTarget.username || "无账号"}）吗？此操作不可恢复。`
                  : "删除后无法恢复，确定要删除该条密码记录吗？"}
              </SheetDescription>
            </SheetHeader>
            <div className="mt-5 flex gap-3">
              <Button variant="outline" className="h-11 flex-1" onClick={() => setDeleteTarget(null)}>
                取消
              </Button>
              <Button variant="destructive" className="h-11 flex-1" onClick={confirmDelete}>
                删除
              </Button>
            </div>
          </SheetContent>
        </Sheet>
      ) : (
        <Dialog open={deleteTarget !== null} onOpenChange={(v) => !v && setDeleteTarget(null)}>
          <DialogContent className="rounded-2xl sm:max-w-[380px]">
            <DialogHeader>
              <DialogTitle>确认删除</DialogTitle>
              <DialogDescription>
                {deleteTarget
                  ? `确定要删除「${deleteTarget.app_name}」（${deleteTarget.username || "无账号"}）吗？此操作不可恢复。`
                  : "删除后无法恢复，确定要删除该条密码记录吗？"}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
                取消
              </Button>
              <Button variant="destructive" onClick={confirmDelete}>
                删除
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      <ImportPasswordDialog open={!!importData} onClose={() => setImportData(null)} onConfirm={handleImportConfirm} />
    </div>
  );
}
