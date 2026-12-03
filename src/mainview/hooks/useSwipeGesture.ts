import { useRef, useCallback } from "react";

interface SwipeOptions {
  /** 触发阈值（px），默认 80 */
  threshold?: number;
  /** 最大角度偏差（度），默认 30 */
  maxAngle?: number;
  /** 回调 */
  onSwipe: () => void;
}

/**
 * 轻量级滑动检测 hook，基于 Pointer Events API
 * direction: "right" = 右滑返回, "left" = 左滑关闭
 */
export function useSwipeGesture(direction: "left" | "right", options: SwipeOptions) {
  const { threshold = 80, maxAngle = 30, onSwipe } = options;
  const startX = useRef(0);
  const startY = useRef(0);
  const tracking = useRef(false);

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    startX.current = e.clientX;
    startY.current = e.clientY;
    tracking.current = true;
  }, []);

  const handlePointerUp = useCallback(
    (e: React.PointerEvent) => {
      if (!tracking.current) return;
      tracking.current = false;

      const dx = e.clientX - startX.current;
      const dy = e.clientY - startY.current;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);

      // 检查角度是否在允许范围内
      if (absDx === 0) return;
      const angle = Math.atan2(absDy, absDx) * (180 / Math.PI);
      if (angle > maxAngle) return;

      // 检查方向和距离
      if (direction === "right" && dx > threshold) {
        onSwipe();
      } else if (direction === "left" && dx < -threshold) {
        onSwipe();
      }
    },
    [direction, threshold, maxAngle, onSwipe],
  );

  const handlePointerCancel = useCallback(() => {
    tracking.current = false;
  }, []);

  return {
    handlers: {
      onPointerDown: handlePointerDown,
      onPointerUp: handlePointerUp,
      onPointerCancel: handlePointerCancel,
    },
  };
}
