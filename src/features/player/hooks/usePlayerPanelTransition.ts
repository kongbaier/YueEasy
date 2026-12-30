import { useEffect, useRef } from 'react';
import { animate } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { PLAYER_PAGE_PATH, usePlayerPage } from './usePlayerPage';
import { usePlayer } from './usePlayer';
import { usePlayerPanelStore } from '@/features/player/stores/playerPanelStore';
import {
  PANEL_COVER_SIZE,
  PLAYER_FLIP_EASE,
  PLAYER_FLIP_MS,
} from '@/features/player/constants';
import { measureCoverAnchor } from '@/features/player/lib/panel-cover';
import { usePrefersReducedMotion } from '@/shared/hooks/usePrefersReducedMotion';
import { decodeImage, getNcmImageUrl } from '@/shared/utils/image';

const FLIP_SECONDS = PLAYER_FLIP_MS / 1000;

/** 元素当前的 transform（没有则 null）。飞行被打断时用它当第一帧，避免先跳回起点。 */
const currentTransform = (el: HTMLElement | null): string | null => {
  if (!el) return null;
  const value = getComputedStyle(el).transform;
  return value && value !== 'none' ? value : null;
};

/**
 * 封面 FLIP：让 `el` 从播放栏那一小块「假装」长到自己的位置（或反过来）。
 * 用 live 元素做 transform —— 不走快照，所以不受面板透明度 / 窗口材质的影响。
 *
 * 起点取「当前计算值」而不是固定写死：
 * - 首次进场时元素还没有 transform → 用 `flown`（从播放栏起飞）；
 * - 飞行**被打断**（进场中途退场 / 退场中途重新打开）时 → 从当前帧接着飞。
 */
const flyCover = (
  el: HTMLElement | null,
  origin: DOMRect | null,
  direction: 'in' | 'out',
  duration: number,
): Promise<unknown> => {
  if (!el || !origin) return Promise.resolve();
  const box = el.getBoundingClientRect();
  if (!box.width || !box.height || !origin.width || !origin.height) {
    return Promise.resolve();
  }

  const dx = origin.left + origin.width / 2 - (box.left + box.width / 2);
  const dy = origin.top + origin.height / 2 - (box.top + box.height / 2);
  const scale = origin.width / box.width;
  const flown = `translate(${dx}px, ${dy}px) scale(${scale})`;
  const home = 'translate(0px, 0px) scale(1)';

  const start = currentTransform(el) ?? (direction === 'in' ? flown : home);
  const end = direction === 'in' ? home : flown;

  return animate(
    el,
    { transform: [start, end] },
    { duration, ease: PLAYER_FLIP_EASE },
  ).finished.catch(() => {});
};

/**
 * 播放页开合的**编排**（ViewModel）—— 面板组件只拿两个 ref 去挂 DOM。
 *
 * 相位（`playerPanelStore.phase`）是唯一输入：一条 effect 覆盖 `opening` / `closing`
 * 两个**动作相位**，跑完再把结果落回状态机（`markOpen` / `finishClosing`）。
 *
 * 中断不靠 `cancelled` 标记，而靠两件结构性的事：
 * 1. motion 新建同属性动画时会 `stop()` 掉旧的（并把当前帧提交成内联样式），所以
 *    「进场飞一半被退场接管」是自然衔接，不需要我们手动 cancel；
 * 2. 被 stop 的动画，`finished` **永不 settle** —— 所以「谁先真的跑完，谁去落状态」，
 *    旧的那批动画连 then 都进不来。StrictMode 重复执行 effect 也因此是无害的：
 *    后来那批接管、先完成、落一次状态，前一批永远沉默。
 */
export function usePlayerPanelTransition() {
  const panelRef = useRef<HTMLDivElement>(null);
  const coverRef = useRef<HTMLDivElement>(null);
  const phase = usePlayerPanelStore((s) => s.phase);
  const reduceMotion = usePrefersReducedMotion();
  const { close } = usePlayerPage();
  const { currentTrack, queue } = usePlayer();

  const navigate = useNavigate();
  // 动画跑完时要导航，但不能把 navigate 放进 effect 依赖：它的 identity 每次导航都变，
  // 进依赖 = 每次路由变化都重启一遍 300ms 动画
  const navigateRef = useRef(navigate);
  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  /** 进场开始那一刻的 URL：跑完只有「URL 原地没动」才换成 /player */
  const entryPathRef = useRef<string | null>(null);

  useEffect(() => {
    if (phase !== 'opening' && phase !== 'closing') return;
    const panel = panelRef.current;
    if (!panel) return;

    const direction = phase === 'opening' ? 'in' : 'out';

    if (direction === 'in') entryPathRef.current = window.location.pathname;

    /**
     * 跑完之后的收尾。**落状态前再读一次相位**：这批动画可能已经被后来的相位接管
     * （那种情况下 `finished` 不会 settle，走不到这里，但 StrictMode / 降级路径仍要防）。
     */
    const settle = () => {
      const store = usePlayerPanelStore.getState();
      if (direction === 'in') {
        if (store.phase !== 'opening') return;
        store.markOpen();
        /**
         * 进场跑完才把 URL 换成 /player（那时板子 A 已经不可见，卸掉它的页面没人看得出来）。
         * 只在一个条件下导航：**URL 从进场开始到现在没动过** —— 用户在这 300ms 里点了
         * 面板里的歌手 / 用户链接的话，抢回 URL 会变成「刚跳走又被拽回播放页」。
         * 用 `window.location`（router 是同步 push 的）而不是 render 期的 location，
         * 这样在 React 提交之前就能看到用户的跳转意图。
         */
        if (
          entryPathRef.current !== null &&
          entryPathRef.current === window.location.pathname &&
          entryPathRef.current !== PLAYER_PAGE_PATH
        ) {
          navigateRef.current(PLAYER_PAGE_PATH);
        }
        return;
      }
      store.finishClosing();
    };

    if (reduceMotion) {
      // 系统要求减少动效：直接落终态。不走零时长 WAAPI —— 它是否触发 onfinish 不值一赌
      panel.style.opacity = direction === 'in' ? '1' : '0';
      settle();
      return;
    }

    const origin = measureCoverAnchor();
    void Promise.allSettled([
      animate(
        panel,
        { opacity: direction === 'in' ? 1 : 0 },
        {
          duration: FLIP_SECONDS,
          ease: direction === 'in' ? 'easeOut' : 'easeIn',
        },
      ).finished,
      flyCover(coverRef.current, origin, direction, FLIP_SECONDS),
    ]).then(settle);
  }, [phase, reduceMotion]);

  // 安全网：面板开着但无歌可播（如自然播完最后一首）→ 自动退出去。
  // 用户触发的空队列类操作已在处理器里统一「先退页面、再变更」（见 PlayerPageQueue）。
  useEffect(() => {
    if (phase === 'closed' || currentTrack) return;
    void close();
  }, [phase, currentTrack, close]);

  // 预加载下一首封面（限尺寸，避免解码原始大图）
  useEffect(() => {
    if (!currentTrack) return;
    const idx = queue.findIndex((t) => t.id === currentTrack.id);
    const next = queue[idx + 1];
    if (next?.album?.picUrl) {
      void decodeImage(getNcmImageUrl(next.album.picUrl, PANEL_COVER_SIZE));
    }
  }, [currentTrack, queue]);

  return { panelRef, coverRef };
}
