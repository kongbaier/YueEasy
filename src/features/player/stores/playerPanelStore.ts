import { create } from 'zustand';

/**
 * 播放页**面板**的生命周期（纯 UI 相位，不是「页面」）。
 *
 * 为什么是面板、不是路由页：想要的效果是「一块板子透明度降、另一块升」——那要求
 * 两块板子在淡变期间**同时在文档里**。而路由换页会把上一页的 DOM 卸掉（KeepAlive 摘挂），
 * 只剩一块板子就没什么可交叉淡变的了。所以：
 *
 * - 应用（外壳 + 当前页）是一块板子，始终挂载，进入时整块 `opacity 1 → 0`；
 * - 播放页是另一块板子，挂在**布局层**（`AppLayout`），不参与 outlet 换页，
 *   进入时 `opacity 0 → 1`，退出时反过来。
 *
 * 相位是**唯一真相**（不是 `visible` + `closing` 两个 bool 在他们能组合出的 4 种状态里
 * 靠约定挑 3 种用）：
 *
 * ```
 * closed ──open──▶ opening ──markOpen──▶ open
 *   ▲                  │                  │
 *   │                  └──startClosing────┤
 *   │                                     ▼
 *   └──────finishClosing────────────── closing
 *                                         │
 *                        open ◀───────────┘   （退场中途重新打开 = 反向）
 * ```
 *
 * 相位从哪来、到哪去都写在动作里：`open()` 在 `closing` 上也能用（反向进场），
 * 在 `opening|open` 上是幂等的；`startClosing()` / `markOpen()` / `finishClosing()`
 * 都只在自己的来源相位上生效，其它相位一律不动。调用方不需要 `if` 判条件 —— 这正是
 * 「联动动作写在命令根部」的意思。
 */
export type PlayerPanelPhase = 'closed' | 'opening' | 'open' | 'closing';

interface PlayerPanelState {
  phase: PlayerPanelPhase;
  /**
   * 退出命令已经受理、但窗口/导航还没准备好进入 `closing`。
   *
   * 全屏退出需要先恢复窗口；动画却要等视口几何稳定后才能量封面。这段准备期
   * 没有独立视觉相位，但必须挡住重复点击产生的第二次退出命令。
   */
  exitPending: boolean;
  /**
   * 退场**动画跑完、面板卸下之后**要执行的一次性收尾。
   * 用于「先退页面、再清空队列」这类动作：动画期间列表保持原样（退场看得见的是旧画面），
   * 也让封面 FLIP 还能量到仍然存在的播放栏封面。
   */
  afterExit: (() => void) | null;
  /** opening | open → 登记一次退出；已有退出请求时返回 false。 */
  beginExit: () => boolean;
  /** closed | closing → opening（退场中途重新打开 = 反向进场） */
  open: () => void;
  /** opening | open → closing（其它相位幂等） */
  startClosing: () => void;
  /** opening → open（进场动画跑完） */
  markOpen: () => void;
  /** closing → closed（退场动画跑完，面板该卸下了），顺带跑掉 `afterExit` */
  finishClosing: () => void;
  /** 登记退场收尾（只登记，不触发；`close(afterExit)` 用） */
  scheduleAfterExit: (fn: (() => void) | undefined) => void;
}

export const usePlayerPanelStore = create<PlayerPanelState>()((set, get) => ({
  phase: 'closed',
  exitPending: false,
  afterExit: null,

  beginExit: () => {
    const state = get();
    if (
      state.exitPending ||
      (state.phase !== 'opening' && state.phase !== 'open')
    ) {
      return false;
    }
    set({ exitPending: true });
    return true;
  },

  open: () =>
    set((s) =>
      s.phase === 'closed' || s.phase === 'closing'
        ? { phase: 'opening', exitPending: false }
        : s,
    ),

  startClosing: () =>
    set((s) =>
      s.phase === 'opening' || s.phase === 'open'
        ? { phase: 'closing', exitPending: false }
        : s,
    ),

  markOpen: () => set((s) => (s.phase === 'opening' ? { phase: 'open' } : s)),

  finishClosing: () => {
    if (get().phase !== 'closing') return;
    // 先落相位（面板随之卸载），再跑收尾：收尾可能改队列 / 把当前曲置空，
    // 若还在 closing 相位上，面板的安全网会再触发一次 close()
    const { afterExit } = get();
    set({ phase: 'closed', exitPending: false, afterExit: null });
    afterExit?.();
  },

  scheduleAfterExit: (fn) => {
    // 不传就不动：`close()` 会被安全网 / 布局层重复调用，无条件覆盖会把真正的收尾弄丢
    if (fn) set({ afterExit: fn });
  },
}));
