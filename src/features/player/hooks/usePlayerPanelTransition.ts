import { useEffect, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { useNavigate } from 'react-router-dom';
import { PLAYER_PAGE_PATH, usePlayerPage } from './usePlayerPage';
import { usePlayer } from './usePlayer';
import { usePlayerPanelStore } from '@/features/player/stores/playerPanelStore';
import {
  PANEL_COVER_SIZE,
  PLAYER_FLIP_EASE,
  PLAYER_FLIP_MS,
  PLAYER_FLIP_REVERSE_EASE,
} from '@/features/player/constants';
import { measureCoverAnchor } from '@/features/player/lib/panel-cover';
import { usePrefersReducedMotion } from '@/shared/hooks/usePrefersReducedMotion';
import { decodeImage, getNcmImageUrl } from '@/shared/utils/image';

type TransitionDirection = 'opening' | 'closing';

const IDENTITY_MATRIX = 'matrix(1, 0, 0, 1, 0, 0)';
const ENTER_EASE = `cubic-bezier(${PLAYER_FLIP_EASE.join(', ')})`;
const EXIT_EASE = `cubic-bezier(${PLAYER_FLIP_REVERSE_EASE.join(', ')})`;

interface TransitionElements {
  app: HTMLDivElement;
  panel: HTMLDivElement;
  cover: HTMLDivElement | null;
}

interface TransitionRun {
  id: number;
  direction: TransitionDirection;
  elements: TransitionElements;
  animations: Animation[];
  /** 封面落回播放栏时的矩阵；只用于按方向提交最终内联样式。 */
  flown: string | null;
}

const currentOpacity = (element: HTMLElement, fallback: number): number => {
  const value = Number.parseFloat(getComputedStyle(element).opacity);
  return Number.isFinite(value) ? value : fallback;
};

const setMotionHints = (elements: TransitionElements): void => {
  elements.app.style.willChange = 'opacity';
  elements.panel.style.willChange = 'opacity';
  if (elements.cover) elements.cover.style.willChange = 'transform';
};

const clearMotionHints = (elements: TransitionElements): void => {
  elements.app.style.willChange = '';
  elements.panel.style.willChange = '';
  if (elements.cover) elements.cover.style.willChange = '';
};

/** 让应用板重新可渲染、可交互，但保留当前 opacity，供退场动画从 0 起跑。 */
const revealAppForTransition = (app: HTMLDivElement): void => {
  app.style.visibility = 'visible';
  app.inert = false;
  app.removeAttribute('aria-hidden');
};

const setAppBehindPanel = (app: HTMLDivElement): void => {
  app.style.opacity = '1';
  revealAppForTransition(app);
};

const setAppSettledBehindPlayer = (app: HTMLDivElement): void => {
  app.style.opacity = '0';
  app.style.visibility = 'hidden';
  app.inert = true;
  app.setAttribute('aria-hidden', 'true');
};

/**
 * 从当前真实高度缩小到播放栏锚点。
 *
 * 使用 DOMMatrix 而不是拼 `translate() scale()` 字符串：打断/重建时矩阵都是同一类型，
 * 浏览器不需要在两套 transform 表示之间做离散切换。
 */
const flownTransform = (
  cover: HTMLDivElement,
  origin: DOMRect | null,
): string | null => {
  if (!origin || !origin.width || !origin.height) return null;
  const box = cover.getBoundingClientRect();
  if (!box.width || !box.height) return null;

  const dx = origin.left + origin.width / 2 - (box.left + box.width / 2);
  const dy = origin.top + origin.height / 2 - (box.top + box.height / 2);
  const scale = origin.width / box.width;
  return new DOMMatrix().translate(dx, dy).scale(scale).toString();
};

const settleWebAnimation = (animation: Animation): void => {
  try {
    animation.commitStyles();
  } catch {
    // 元素在动画结束同帧被卸载时没有可提交的计算样式；终态会由下面的显式赋值补齐。
  }
  animation.cancel();
};

/**
 * 播放页开合的 ViewModel 与动画控制器。
 *
 * **一个时钟**：应用板透明度、面板透明度和封面矩阵由同一批 WAAPI 动画驱动，并在同一
 * layout effect 中启动。正向使用 `PLAYER_FLIP_EASE`；已稳定打开后的反向退场使用它的
 * 时间镜像 `PLAYER_FLIP_REVERSE_EASE`，所以退场任一时刻都是进场对应时刻的倒放。
 *
 * **打断就是倒放**：opening 中途收到 closing（或反过来）不新建第二套动画，而是直接
 * `reverse()` 正在播放的同一批动画。位置、速度与缓动都从当前帧连续折返，不会跳回端点。
 *
 * 动画结束后先 commit 再 cancel，把值写回内联样式并释放动画对象；`will-change` 只在
 * 这 300ms 存在，稳定页面不会长期保留整窗合成层。
 */
export function usePlayerPanelTransition(
  appBoardRef: RefObject<HTMLDivElement | null>,
) {
  const panelRef = useRef<HTMLDivElement>(null);
  const coverRef = useRef<HTMLDivElement>(null);
  const runningRef = useRef<TransitionRun | null>(null);
  const runIdRef = useRef(0);
  const phase = usePlayerPanelStore((s) => s.phase);
  const reduceMotion = usePrefersReducedMotion();
  const { close } = usePlayerPage();
  const { currentTrack, queue } = usePlayer();

  const navigate = useNavigate();
  // navigate 的 identity 随路由变化；放进动画 effect 依赖会把同一段动画重新点一次。
  const navigateRef = useRef(navigate);
  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  /** 进场开始那一刻的 URL：跑完只有「URL 原地没动」才换成 /player。 */
  const entryPathRef = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (phase !== 'opening' && phase !== 'closing') return;

    const app = appBoardRef.current;
    const panel = panelRef.current;
    if (!app || !panel) return;
    const elements: TransitionElements = {
      app,
      panel,
      cover: coverRef.current,
    };

    if (phase === 'opening') entryPathRef.current = window.location.pathname;

    const settle = (direction: TransitionDirection): boolean => {
      const store = usePlayerPanelStore.getState();

      if (direction === 'opening') {
        if (store.phase !== 'opening') return false;
        store.markOpen();
        /**
         * 进场跑完才把 URL 换成 /player（那时应用板已经不可见）。只在一个条件下导航：
         * URL 从进场开始到现在没动过；否则用户刚点走的歌手/用户页会被抢回来。
         */
        if (
          entryPathRef.current !== null &&
          entryPathRef.current === window.location.pathname &&
          entryPathRef.current !== PLAYER_PAGE_PATH
        ) {
          navigateRef.current(PLAYER_PAGE_PATH);
        }
        return true;
      }

      if (store.phase !== 'closing') return false;
      store.finishClosing();
      return true;
    };

    /**
     * 提交终态并落相位。它只在当前 run 的进度真正跑完后调用；相位若已经换了方向，
     * 留给下一轮 effect 从当前帧接管，不在这里抢跑。
     */
    const commitFinishedRun = (finishedRun: TransitionRun): void => {
      const direction = finishedRun.direction;
      const store = usePlayerPanelStore.getState();
      if (
        (direction === 'opening' && store.phase !== 'opening') ||
        (direction === 'closing' && store.phase !== 'closing')
      ) {
        return;
      }

      runningRef.current = null;
      for (const animation of finishedRun.animations) {
        settleWebAnimation(animation);
      }
      clearMotionHints(finishedRun.elements);

      if (direction === 'opening') {
        panel.style.opacity = '1';
        if (coverRef.current) coverRef.current.style.transform = 'none';
        setAppSettledBehindPlayer(app);
      } else {
        panel.style.opacity = '0';
        if (coverRef.current) {
          coverRef.current.style.transform = finishedRun.flown ?? 'none';
        }
        setAppBehindPanel(app);
      }
      settle(direction);
    };

    if (reduceMotion) {
      const active = runningRef.current;
      if (active) {
        for (const animation of active.animations) animation.cancel();
        runningRef.current = null;
      }
      clearMotionHints(elements);

      if (phase === 'opening') {
        panel.style.opacity = '1';
        if (elements.cover) elements.cover.style.transform = 'none';
        setAppSettledBehindPlayer(app);
      } else {
        panel.style.opacity = '0';
        if (elements.cover) elements.cover.style.transform = 'none';
        setAppBehindPanel(app);
      }
      settle(phase);
      return;
    }

    const active = runningRef.current;
    // StrictMode 会把同一 phase 的 effect 执行两遍；已有同向动画时第二次必须完全幂等。
    if (active?.direction === phase) return;

    /**
     * 中途反向：直接倒放同一批动画。`finished` 是异步的，旧 run 的 watcher 即使随后
     * settle，也会因为 `runningRef.current` 已换成新对象而静默退出。
     */
    if (active) {
      const resumed: TransitionRun = {
        ...active,
        id: ++runIdRef.current,
        direction: phase,
      };
      runningRef.current = resumed;
      for (const animation of resumed.animations) animation.reverse();

      void Promise.all(
        resumed.animations.map((animation) => animation.finished),
      )
        .then(() => {
          if (runningRef.current !== resumed) return;
          commitFinishedRun(resumed);
        })
        .catch(() => {});
      return;
    }

    // 全新退场时先让应用板重新进入渲染树，但保持 opacity=0；此时面板仍完全不透明。
    if (phase === 'closing') revealAppForTransition(app);
    setMotionHints(elements);

    const duration = PLAYER_FLIP_MS;
    const ease = phase === 'opening' ? ENTER_EASE : EXIT_EASE;
    const animations: Animation[] = [
      app.animate(
        [
          {
            opacity: currentOpacity(app, phase === 'opening' ? 1 : 0),
          },
          { opacity: phase === 'opening' ? 0 : 1 },
        ],
        { duration, easing: ease, fill: 'both' },
      ),
      panel.animate(
        [
          {
            opacity: currentOpacity(panel, phase === 'opening' ? 0 : 1),
          },
          { opacity: phase === 'opening' ? 1 : 0 },
        ],
        { duration, easing: ease, fill: 'both' },
      ),
    ];

    let flown: string | null = null;
    if (elements.cover) {
      flown = flownTransform(elements.cover, measureCoverAnchor());
      if (flown) {
        animations.push(
          elements.cover.animate(
            [
              {
                transform: phase === 'opening' ? flown : IDENTITY_MATRIX,
              },
              {
                transform: phase === 'opening' ? IDENTITY_MATRIX : flown,
              },
            ],
            { duration, easing: ease, fill: 'both' },
          ),
        );
      }
    }

    const run: TransitionRun = {
      id: ++runIdRef.current,
      direction: phase,
      elements,
      animations,
      flown,
    };
    runningRef.current = run;

    void Promise.all(animations.map((animation) => animation.finished))
      .then(() => {
        if (runningRef.current !== run) return;
        commitFinishedRun(run);
      })
      .catch(() => {});
  }, [appBoardRef, phase, reduceMotion]);

  // 安全网：面板开着但无歌可播（如自然播完最后一首）→ 自动退出去。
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
