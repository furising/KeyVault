/**
 * 密码强度计算工具
 */

export interface PasswordStrength {
  /** 0-100 百分比 */
  score: number;
  /** 中文标签 */
  label: string;
  /** Tailwind 颜色类 */
  color: string;
}

/** 计算密码强度 */
export function getPasswordStrength(password: string): PasswordStrength {
  if (!password) return { score: 0, label: "", color: "" };

  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^a-zA-Z0-9]/.test(password)) score += 1;

  if (score <= 2) return { score: Math.max(score * 20, 15), label: "弱", color: "bg-red-500" };
  if (score <= 3) return { score: 60, label: "中", color: "bg-yellow-500" };
  if (score <= 4) return { score: 80, label: "强", color: "bg-green-500" };
  return { score: 100, label: "很强", color: "bg-emerald-500" };
}
