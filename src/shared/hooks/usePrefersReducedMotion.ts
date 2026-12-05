import { useSyncExternalStore } from 'react';

const REDUCE_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

const subscribe = (callback: () => void) => {
  const mql = window.matchMedia(REDUCE_MOTION_QUERY);
  mql.addEventListener('change', callback);
  return () => mql.removeEventListener('change', callback);
};

const getSnapshot = () => window.matchMedia(REDUCE_MOTION_QUERY).matches;

const getServerSnapshot = () => false;

/**
 * 系统「减少动态效果」的响应式包装。
 *
 * 全站的动效退让都读这一个判据（`CrossfadeImage` 的交叉淡出、播放页开合的 flip、
 * `AppLayout` 板子 A 的过渡）：散落在各组件里手写 matchMedia 会漏掉某一条路径，
 * 表现为「开了减少动效，但某个一次性动画照旧跑」。
 *
 * `shared/lib/viewTransition` 里另有一个非 hook 版本（`prefersReducedMotion()`），
 * 给不在 React 里的调用点（`canRunViewTransition`）用；两者是同一个查询串。
 */
export const usePrefersReducedMotion = (): boolean =>
  useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
