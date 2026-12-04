import { useEffect, useState } from "react";

export interface ViewportSize {
  /** 可视区高度：软键盘弹起时为键盘上方区域高度 */
  height: number;
  /** 可视区顶部相对布局视口的偏移（adjustPan 时非 0） */
  offsetTop: number;
  /** 是否检测到软键盘（可视区比布局视口小 120px 以上） */
  keyboardVisible: boolean;
}

function readViewport(): ViewportSize {
  const vv = window.visualViewport;
  const layoutHeight = window.innerHeight;
  const height = vv?.height ?? layoutHeight;
  const offsetTop = vv?.offsetTop ?? 0;
  const keyboardVisible = layoutHeight - height > 120;
  return { height, offsetTop, keyboardVisible };
}

/** 采样间隔（毫秒） */
const SAMPLE_INTERVAL = 30;
/** 连续多少次采样读到相同值才认为是稳定值（30ms × 6 ≈ 180ms） */
const STABLE_SAMPLES = 6;
/** 像素容差：小于此差异视为同一值 */
const EPSILON = 2;

/**
 * 订阅 visualViewport，返回软键盘上方的安全高度。
 *
 * 软键盘弹起是一次持续动画，visualViewport.height 会连续变化，且可能在某个
 * 中间态停顿（输入法候选栏切换、不同 WebView 事件序列不完整等）。单纯的事件
 * 时间去抖会把停顿误当成最终高度，导致抽屉高度被定格在中间值——典型表现是
 * 首次点「+」打开时抽屉只剩一小截、关闭后再开才正常。
 *
 * 这里改为 setInterval 主动轮询 + 连续稳定确认：
 * - 不依赖 resize/scroll 事件序列是否完整，也不依赖 rAF（后台会暂停），
 *   每 30ms 主动读取真实值；
 * - 只有连续 STABLE_SAMPLES 次保持一致才采纳新值，过滤动画中间态；
 * - 即便某个中间态偶发被采纳，只要后续值还在变，最终稳定值仍会被采纳修正，
 *   不会出现「定格在错误高度」。
 */
export function useVisualViewport(): ViewportSize {
  const [viewport, setViewport] = useState<ViewportSize>(readViewport);

  useEffect(() => {
    let lastSample: ViewportSize | null = null;
    let stableSamples = 0;
    let published = readViewport();

    const tick = () => {
      const current = readViewport();

      const sameAsLast =
        lastSample !== null &&
        Math.abs(current.height - lastSample.height) <= EPSILON &&
        Math.abs(current.offsetTop - lastSample.offsetTop) <= EPSILON;

      stableSamples = sameAsLast ? stableSamples + 1 : 0;
      lastSample = current;

      const changed =
        Math.abs(current.height - published.height) > EPSILON ||
        Math.abs(current.offsetTop - published.offsetTop) > EPSILON;

      // 只在连续稳定后发布，避免把键盘动画中间态当成最终高度
      if (stableSamples >= STABLE_SAMPLES && changed) {
        published = current;
        setViewport(current);
      }
    };

    const timer = window.setInterval(tick, SAMPLE_INTERVAL);
    return () => window.clearInterval(timer);
  }, []);

  return viewport;
}
