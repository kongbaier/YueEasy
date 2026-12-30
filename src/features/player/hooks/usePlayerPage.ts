import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { setFullscreen } from '@/tauri/window';
import { usePlayerPanelStore } from '@/features/player/stores/playerPanelStore';
import { useWindowStore } from '@/shared/stores/windowStore';

/** 播放页的路由 —— 只做 URL / 返回键镜像，画面由布局层的面板负责（见 playerPanelStore）。 */
export const PLAYER_PAGE_PATH = '/player';

/** 等一帧：让全屏恢复后的窗口尺寸真正落到视口上（IPC 回来 ≠ WebView 已重新布局）。 */
const nextFrame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * 播放页的 VM 门面。**开关不是导航，是两块板子的交叉淡变**：
 *
 * - `open()`：只翻相位（`closed|closing → opening`）。动画与「进场跑完再导航」都在
 *   面板的 viewmodel（`usePlayerPanelTransition`）里；
 * - `close(afterExit?)`：普通窗口在同一帧登记背景页并进入 `closing`；只有真实全屏时
 *   才等待窗口恢复，再量封面并起退场动画。全屏必须等：退场里封面要 FLIP 回播放栏，
 *   坐标必须是窗口化之后的坐标。
 *
 * `afterExit` 挂在**退场动画结束**（面板卸下之后）执行，不是导航之后立刻：清空队列 /
 * 移除最后一首靠它 —— 动画期间列表保持原样（退出去看到的是清空前的内容），
 * 播放栏封面也还在，退场的封面 FLIP 不会因为「目标消失」而静默失效。
 *
 * 不在播放页时 `close()` 只跑收尾（安全网 / 重复调用不会挂住）。
 *
 * 收全屏另外挂在「离开 /player」这个观察点（`AppLayout`）兜底其它出口，见 AGENTS §3。
 */
export function usePlayerPage() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isOpen = pathname === PLAYER_PAGE_PATH;
  const phase = usePlayerPanelStore((s) => s.phase);

  const open = useCallback(() => {
    usePlayerPanelStore.getState().open();
  }, []);

  const close = useCallback(
    async (afterExit?: () => void) => {
      const store = usePlayerPanelStore.getState();
      // 命令根部挡重复：全屏恢复期间用户能再次点到返回，第二次请求不能重排收尾或导航。
      if (!store.beginExit()) return;
      store.scheduleAfterExit(afterExit);

      /**
       * 只有真实全屏才需要等。普通/最大化窗口这里不再无谓地跨一次 IPC 和一个 rAF；
       * 点击的同一帧就能让动画控制器拿到 `closing`，不会多出一帧输入延迟。
       */
      if (useWindowStore.getState().state === 'fullscreen') {
        await setFullscreen(false).catch(() => {});
        await nextFrame();
      }

      // 等待期间相位可能已被完成/恢复命令解决，这个异步分支只允许受理中的请求继续。
      if (!usePlayerPanelStore.getState().exitPending) return;

      // 进场动画可能恰好在这段等待中完成并把 URL 换成 /player；以当前 URL 为准。
      if (window.location.pathname === PLAYER_PAGE_PATH) {
        // 深链直接进 /player 时没有上一页（idx === 0），退首页而不是把应用历史退掉
        const idx = (window.history.state as { idx?: number } | null)?.idx;
        if (typeof idx === 'number' && idx > 0) navigate(-1);
        else navigate('/', { replace: true });
      }
      store.startClosing();
    },
    [navigate],
  );

  return {
    isOpen,
    phase,
    /** 面板是否在文档里（进场动画开始 → 退场动画结束） */
    visible: phase !== 'closed',
    /** 退场相位：面板还在，正在淡出 */
    closing: phase === 'closing',
    open,
    close,
  };
}
