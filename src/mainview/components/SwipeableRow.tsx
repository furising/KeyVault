import { useCallback, useEffect, useRef, useState, type PointerEvent, type MouseEvent, type ReactNode } from "react";
import { Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

/** 左滑后露出的删除操作区宽度（与虚拟列表行高 64px 搭配，触控面积充足） */
const ACTION_WIDTH = 84;

interface SwipeableRowProps {
  children: ReactNode;
  /** 当前行是否处于展开状态（同一时刻只允许一行展开） */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDelete: () => void;
  className?: string;
}

/**
 * 左滑露出删除按钮的列表行。
 * - 只接管横向手势，纵向滚动交给浏览器（touch-action: pan-y）
 * - 拖动结束后才提交展开/收起状态，避免误触
 * - 展开时点击行内容只收起，不会误入详情
 */
export default function SwipeableRow({ children, open, onOpenChange, onDelete, className }: SwipeableRowProps) {
  const [dragOffset, setDragOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ x: number; y: number; base: number } | null>(null);
  const offsetRef = useRef(open ? -ACTION_WIDTH : 0);
  const suppressClick = useRef(false);

  // 非拖动状态下直接由 open 决定位置，避免 effect 同步状态引起级联渲染
  const offset = dragging ? dragOffset : open ? -ACTION_WIDTH : 0;

  // 滑动结束后浏览器仍可能补发一次 click，短时间内吞掉它
  useEffect(() => {
    if (!suppressClick.current) return;
    const timer = window.setTimeout(() => {
      suppressClick.current = false;
    }, 350);
    return () => window.clearTimeout(timer);
  }, [dragOffset]);

  const handlePointerDown = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const base = open ? -ACTION_WIDTH : 0;
      offsetRef.current = base;
      start.current = { x: e.clientX, y: e.clientY, base };
    },
    [open],
  );

  const handlePointerMove = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      const s = start.current;
      if (!s) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (!dragging) {
        // 起手方向不明确时不拦截，保证列表可以正常纵向滚动
        if (Math.abs(dx) < 8 || Math.abs(dx) <= Math.abs(dy)) return;
        setDragging(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // 某些 WebView 不支持 pointer capture，忽略即可
        }
      }
      const next = Math.max(-ACTION_WIDTH, Math.min(0, s.base + dx));
      offsetRef.current = next;
      setDragOffset(next);
    },
    [dragging],
  );

  const handlePointerUp = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      const s = start.current;
      start.current = null;
      if (!s || !dragging) return;
      const dx = e.clientX - s.x;
      const shouldOpen = offsetRef.current < -ACTION_WIDTH / 2 || dx < -ACTION_WIDTH / 2;
      setDragging(false);
      onOpenChange(shouldOpen);
      suppressClick.current = true;
    },
    [dragging, onOpenChange],
  );

  const handlePointerCancel = useCallback(() => {
    start.current = null;
    if (dragging) setDragging(false);
  }, [dragging]);

  const handleClickCapture = useCallback(
    (e: MouseEvent<HTMLDivElement>) => {
      if (suppressClick.current) {
        e.preventDefault();
        e.stopPropagation();
        suppressClick.current = false;
        return;
      }
      if (open) {
        // 已展开时点击行内容只收起操作区，不进入详情
        e.preventDefault();
        e.stopPropagation();
        onOpenChange(false);
      }
    },
    [onOpenChange, open],
  );

  return (
    <div className={cn("relative h-full overflow-hidden", className)} style={{ touchAction: "pan-y" }}>
      <button
        type="button"
        aria-label="删除密码"
        className="absolute inset-y-0 right-0 flex flex-col items-center justify-center gap-1 bg-destructive text-destructive-foreground active:brightness-90"
        style={{ width: ACTION_WIDTH }}
        onClick={() => {
          onOpenChange(false);
          onDelete();
        }}
      >
        <Trash2 className="h-5 w-5" />
        <span className="text-xs font-medium">删除</span>
      </button>
      <div
        className={cn("relative h-full w-full bg-card", !dragging && "transition-transform duration-200 ease-out")}
        style={{ transform: `translateX(${offset}px)` }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onClickCapture={handleClickCapture}
      >
        {children}
      </div>
    </div>
  );
}
