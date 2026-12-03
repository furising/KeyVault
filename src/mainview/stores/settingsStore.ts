/**
 * 设置状态管理
 * 管理快捷键、自动锁定等用户自定义配置
 */
import { create } from "zustand";
import { settingsApi } from "@/lib/api";

/** 设置键名常量 */
const KEYS = {
  TOGGLE_PRIVATE_HOTKEY: "hotkey_toggle_private",
  AUTO_LOCK_TIMEOUT: "auto_lock_timeout_seconds",
} as const;

/** 默认快捷键 */
export const DEFAULT_TOGGLE_PRIVATE_HOTKEY = "F8";

/** 默认自动锁定超时（秒）：切后台/失焦 5 分钟后自动锁定；0 表示立即锁定，-1 表示不自动锁定 */
export const DEFAULT_AUTO_LOCK_TIMEOUT = 300;

interface SettingsState {
  /** 切换私密分组的快捷键 */
  togglePrivateHotkey: string;
  /** 自动锁定超时（秒） */
  autoLockTimeout: number;
  /** 从后端加载设置 */
  loadSettings: () => Promise<void>;
  /** 更新切换私密分组的快捷键 */
  setTogglePrivateHotkey: (hotkey: string) => Promise<void>;
  /** 更新自动锁定超时 */
  setAutoLockTimeout: (seconds: number) => Promise<void>;
}

export const useSettingsStore = create<SettingsState>((set) => ({
  togglePrivateHotkey: DEFAULT_TOGGLE_PRIVATE_HOTKEY,
  autoLockTimeout: DEFAULT_AUTO_LOCK_TIMEOUT,

  loadSettings: async () => {
    try {
      const results = await Promise.all([
        settingsApi.get(KEYS.TOGGLE_PRIVATE_HOTKEY),
        settingsApi.get(KEYS.AUTO_LOCK_TIMEOUT),
      ]);
      const updates: Partial<SettingsState> = {};
      if (results[0].value) {
        updates.togglePrivateHotkey = results[0].value;
      }
      if (results[1].value) {
        updates.autoLockTimeout = parseInt(results[1].value, 10);
      }
      set(updates);
    } catch {
      // 首次使用时设置不存在，使用默认值
    }
  },

  setTogglePrivateHotkey: async (hotkey: string) => {
    await settingsApi.set(KEYS.TOGGLE_PRIVATE_HOTKEY, hotkey);
    set({ togglePrivateHotkey: hotkey });
  },

  setAutoLockTimeout: async (seconds: number) => {
    await settingsApi.set(KEYS.AUTO_LOCK_TIMEOUT, String(seconds));
    set({ autoLockTimeout: seconds });
  },
}));
