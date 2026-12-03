import { useState, useEffect, useCallback } from "react";
import { ShieldCheck, Copy, Check } from "lucide-react";
import { totpApi } from "@/lib/api";

interface TotpDisplayProps {
  secret: string;
}

/** TOTP 验证码展示组件 - 带倒计时环 */
export default function TotpDisplay({ secret }: TotpDisplayProps) {
  const [code, setCode] = useState("------");
  const [remaining, setRemaining] = useState(30);
  const [period] = useState(30);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      const result = await totpApi.generate(secret);
      setCode(result.code);
      setRemaining(result.remaining);
      setError("");
    } catch (err) {
      setError(String(err));
      setCode("------");
    }
  }, [secret]);

  // 初始加载 + 每秒刷新倒计时
  useEffect(() => {
    refresh();
    const timer = setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          refresh();
          return period;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [refresh, period]);

  const handleCopy = async () => {
    if (code === "------") return;
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (error) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
        <ShieldCheck className="h-4 w-4 shrink-0" />
        <span>TOTP 错误: {error}</span>
      </div>
    );
  }

  // 倒计时环参数
  const radius = 14;
  const circumference = 2 * Math.PI * radius;
  const progress = (remaining / period) * circumference;
  const isUrgent = remaining <= 5;

  return (
    <div className="flex items-center gap-3 rounded-lg border border-border/60 bg-card px-4 py-3">
      {/* 倒计时环 */}
      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center">
        <svg className="h-10 w-10 -rotate-90" viewBox="0 0 36 36">
          <circle cx="18" cy="18" r={radius} fill="none" stroke="currentColor" strokeWidth="2.5" className="text-muted" />
          <circle
            cx="18" cy="18" r={radius} fill="none" stroke="currentColor" strokeWidth="2.5"
            strokeDasharray={circumference}
            strokeDashoffset={circumference - progress}
            strokeLinecap="round"
            className={`transition-all duration-1000 ease-linear ${isUrgent ? "text-red-500" : "text-primary"}`}
          />
        </svg>
        <span className={`absolute text-xs font-bold ${isUrgent ? "text-red-500" : "text-foreground"}`}>
          {remaining}
        </span>
      </div>

      {/* 验证码 */}
      <div className="flex-1">
        <div className="text-xs text-muted-foreground">两步验证码</div>
        <div className="font-mono text-2xl font-bold tracking-widest">{code}</div>
      </div>

      {/* 复制按钮 */}
      <button
        onClick={handleCopy}
        className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        title="复制验证码"
      >
        {copied ? <Check className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
      </button>
    </div>
  );
}
