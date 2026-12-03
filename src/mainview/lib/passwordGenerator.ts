/**
 * 密码学安全的密码生成器
 */

export interface GenerateOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  digits: boolean;
  symbols: boolean;
}

const UPPERCASE = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const LOWERCASE = "abcdefghijklmnopqrstuvwxyz";
const DIGITS = "0123456789";
const SYMBOLS = "!@#$%^&*()_+-=[]{}|;:,.<>?";

export const DEFAULT_OPTIONS: GenerateOptions = {
  length: 16,
  uppercase: true,
  lowercase: true,
  digits: true,
  symbols: true,
};

/** 使用 crypto.getRandomValues 生成密码学安全随机密码 */
export function generatePassword(options: GenerateOptions = DEFAULT_OPTIONS): string {
  const charSets: string[] = [];
  if (options.uppercase) charSets.push(UPPERCASE);
  if (options.lowercase) charSets.push(LOWERCASE);
  if (options.digits) charSets.push(DIGITS);
  if (options.symbols) charSets.push(SYMBOLS);

  if (charSets.length === 0) return "";

  const allChars = charSets.join("");
  const len = Math.max(options.length, charSets.length);

  // 确保每种字符集至少包含一个字符
  const required: string[] = [];
  for (const set of charSets) {
    const idx = crypto.getRandomValues(new Uint32Array(1))[0] % set.length;
    required.push(set[idx]);
  }

  // 填充剩余长度
  const remaining = len - required.length;
  const randomBytes = crypto.getRandomValues(new Uint32Array(remaining));
  const rest: string[] = [];
  for (let i = 0; i < remaining; i++) {
    rest.push(allChars[randomBytes[i] % allChars.length]);
  }

  // 合并并 Fisher-Yates 洗牌
  const result = [...required, ...rest];
  const shuffleRandom = crypto.getRandomValues(new Uint32Array(result.length));
  for (let i = result.length - 1; i > 0; i--) {
    const j = shuffleRandom[i] % (i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result.join("");
}
