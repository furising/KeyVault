import { Search, X, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  /** 顶部搜索态自动聚焦 */
  autoFocus?: boolean;
  /** 防抖等待期间显示轻量反馈 */
  pending?: boolean;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  /** 搜索框失去焦点时回调（参数为当前输入值） */
  onBlur?: (value: string) => void;
  className?: string;
}

/** 搜索栏 - 圆角胶囊设计 */
export default function SearchBar({
  value,
  onChange,
  autoFocus,
  pending,
  onKeyDown,
  onBlur,
  className,
}: SearchBarProps) {
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground/60" />
      <input
        type="search"
        autoFocus={autoFocus}
        enterKeyHint="search"
        placeholder="搜索应用名、账号、网址..."
        className="focus:shadow-soft h-10 w-full appearance-none rounded-xl border-0 bg-muted/60 pl-9 pr-16 text-sm outline-none ring-1 ring-transparent transition-all placeholder:text-muted-foreground/50 focus:bg-background focus:ring-primary/30 [&::-webkit-search-cancel-button]:hidden"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        onBlur={(e) => onBlur?.(e.currentTarget.value)}
      />
      <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center">
        {pending && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin text-muted-foreground/60" />}
        {value && (
          <button
            type="button"
            aria-label="清除搜索"
            className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            onClick={() => onChange("")}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
