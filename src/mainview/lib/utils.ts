import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/** 合并 Tailwind CSS 类名工具函数 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * 将 Tauri 命令抛出的原始错误转成用户可读的提示。
 * 保留无法识别的原始信息，便于排查问题。
 */
export function describeError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  const message = raw.trim();
  if (!message) return "未知错误，请重试";

  const friendly: Array<[RegExp, string]> = [
    [/no such column|no such table/i, "数据字段缺失，请更新到最新版本后重试"],
    [/加密密钥不可用|key.*unavailable/i, "加密密钥不可用，请先解锁应用"],
    [/constraint failed|unique constraint/i, "数据校验失败，请检查输入内容"],
    [/database is locked/i, "数据库正忙，请稍后重试"],
    [/permission denied|unable to open database/i, "无法访问本地数据，请检查应用存储权限"],
    [/invalid|invalid type|deserialize/i, "输入格式有误，请检查后重试"],
  ];

  for (const [pattern, text] of friendly) {
    if (pattern.test(message)) return text;
  }
  return message;
}
