/**
 * 平台检测：Tauri 无边框窗口（titleBarStyle: Overlay + hiddenTitle）下，
 * 桌面端的窗口控制按钮浮在内容之上，需要用拖拽带避开；移动端则用系统状态栏安全区。
 *
 * Tauri macOS WKWebView UA 含 "Macintosh" 且不含 iPhone/iPad；
 * Android WebView UA 含 "Android"。
 */
const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";

/** 原生移动端（有系统状态栏，走 safe-area-inset-top） */
export const IS_MOBILE_NATIVE = /Android|iPhone|iPad|iPod/i.test(ua);

/** 桌面端（macOS / Windows / Linux，窗口控制按钮浮在内容上） */
export const IS_DESKTOP = !IS_MOBILE_NATIVE;
