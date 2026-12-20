import { useEffect, useRef } from 'react';
import KeepAliveRouteOutlet from 'keepalive-for-react-router';
import { useLocation } from 'react-router-dom';
import { setFullscreen } from '@/tauri/window';
import { cn } from '@/shared/utils/cn';
import { PLAYER_PAGE_PATH } from '@/features/player/hooks/usePlayerPage';
import { usePlayerPanelStore } from '@/features/player/stores/playerPanelStore';
import { PLAYER_FLIP_MS } from '@/features/player/constants';
import PlayerPanel from '@/features/player/PlayerPanel';
import { SidebarProvider } from '@/shared/ui/sidebar';
import { useFocusNavigation } from '@/shared/hooks/useFocusNavigation';
import { usePrefersReducedMotion } from '@/shared/hooks/usePrefersReducedMotion';
import { usePlayerSetting } from '@/shared/hooks/useSetting';
import { AppHeader } from './AppHeader';
import { AppSidebar } from './AppSidebar';
import { PageTitleProvider } from './PageTitleContext';
import { RouteViewTransition } from './RouteViewTransition';
import { PlayerBar } from '@/features/player/components/PlayerBar';
import { QueuePanel } from '@/features/player/components/QueueDrawer';

export function AppLayout() {
  // 全应用只装一次：Tab 走区域、方向键走区域内条目（见 shared/lib/focus）
  useFocusNavigation();

  // 播放栏位置：`global` 跨侧栏 + 主区域（占底行）；`main` 以高斯模糊浮层叠在 main 底部（侧栏通到底）。
  // 只切外层 grid-template-areas / 对齐，同一棵树、不 remount PlayerBar（键盘 / 媒体会话 hook 不重注册）
  const [playerBarPosition] = usePlayerSetting('playerBarPosition');
  const playerBarOverlay = playerBarPosition === 'main';

  const { pathname } = useLocation();
  const onPlayerPage = pathname === PLAYER_PAGE_PATH;
  /**
   * 板子 A 什么时候让位：
   * - 进场：面板一出现就让位（两者同时淡变）；
   * - 退场：**进入退出相位时就回来**（`closing` 一翻就淡入），而不是等面板淡出跑完
   *   （回到 `closed`）才回来 —— 那样背景会「等图片到位了才开始变」。
   */
  const panelVisible = usePlayerPanelStore((s) => s.phase !== 'closed');
  const panelClosing = usePlayerPanelStore((s) => s.phase === 'closing');
  const appBoardDimmed = panelVisible && !panelClosing;
  // 系统要求减少动效：板子 A 不做 300ms 淡变（面板那边同样零时长，见
  // usePlayerPanelTransition —— 两边必须一起退化，否则会变成「板子 B 瞬切、板子 A 慢慢淡」）
  const reduceMotion = usePrefersReducedMotion();

  /**
   * 「离开 /player」这一个观察点是**所有出口的兜底**（返回键、侧栏跳转、面板里的
   * 歌手 / 评论用户链接、无歌可播的安全网）：写在这里，主动出口
   * （`usePlayerPage().close()`）与「绕过它」的出口自动一致，见 AGENTS §3。
   *
   * 两件事都要在这里收：
   * - **收全屏**（tao 侧对「已经是窗口态」早退，零副作用）；
   * - **让面板退场**：面板挂在布局层、不参与 outlet 换页，URL 换了它不会自己消失 ——
   *   不在这里收，表现就是「页面已经跳到歌手 / 用户页，播放页还盖在上面」。
   */
  const wasOnPlayerPage = useRef(onPlayerPage);
  useEffect(() => {
    if (wasOnPlayerPage.current && !onPlayerPage) {
      void setFullscreen(false);
      usePlayerPanelStore.getState().startClosing();
    }
    wasOnPlayerPage.current = onPlayerPage;
  }, [onPlayerPage]);

  /**
   * 上面那条只在「/player → 别处」时成立；面板**还没走到 /player** 就已被导航打断
   * （进场淡变的 300ms 里点了面板里的链接）时 URL 是从原页面变走的，那条抓不到。
   * 所以再补一条：面板正在进场/已在场 + pathname 变了 ⇒ 它就是「离开播放页」。
   *
   * 进场不会被误伤：`open()` 不改 pathname，进场跑完那次 `navigate('/player')`
   * 进来直接命中 early return。`close()` 先导航、后 `startClosing`，走到这里时
   * 相位已是 `closing`，也不会重复起退场动画。
   */
  useEffect(() => {
    if (pathname === PLAYER_PAGE_PATH) return;
    const store = usePlayerPanelStore.getState();
    if (store.phase !== 'opening' && store.phase !== 'open') return;
    store.startClosing();
  }, [pathname]);

  /**
   * 「URL 已经是 /player、但相位还是 closed」：刷新在播放页 / 前进后退回到播放页。
   * 这种入口没有「点封面」那个动作，得把相位补上，否则 URL 是播放页、画面是空壳。
   * `open()` 在 opening/open 上幂等，所以这条不用判条件也不会把正在跑的进场
   * 重新打一次。
   */
  useEffect(() => {
    if (!onPlayerPage) return;
    usePlayerPanelStore.getState().open();
  }, [onPlayerPage]);

  return (
    <PageTitleProvider>
      <SidebarProvider defaultOpen={true}>
        {/* data-focus-shell：模态浮层（播放页面板 / 队列抽屉）打开时，
            引擎把「浮层之外的外壳」标 inert，被盖住的页面既不能 Tab 也读不到 */}
        <div
          className="flex h-screen w-screen flex-col text-foreground"
          data-focus-shell
        >
          {/* ═══ 板子 A：应用（外壳 + 当前页）═══
              进入播放页时整块淡出：面板在场时它 `opacity-0 invisible` ——
              `invisible` 不只是看不见，还让它退出焦点序列与辅助技术树（比 inert 便宜）。
              **必须保持挂载与布局**：下面那块板子（`PlayerPanel`）的交叉淡变依赖它也活着，
              封面 FLIP 也要按它里面的 40px 瓦片实时量起点 / 终点。
              时长与面板共用 `PLAYER_FLIP_MS`（唯一来源，见 features/player/constants）。 */}
          <div
            className={cn(
              'relative grid flex-1 overflow-hidden',
              'grid-cols-[auto_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto]',
              // 两块区域模板：侧栏始终在左列；
              // · global：播放栏占满底行（独立一行，不盖内容）；
              // · main：main 与播放栏同占右列全高，播放栏 self-end 叠在 main 底部当浮层
              playerBarOverlay
                ? '[grid-template-areas:"sidebar_main"_"sidebar_main"]'
                : '[grid-template-areas:"sidebar_main"_"bar_bar"]',
              'transition-[opacity,visibility]',
              appBoardDimmed && 'invisible opacity-0',
            )}
            style={{
              transitionDuration: reduceMotion ? '0ms' : `${PLAYER_FLIP_MS}ms`,
            }}
          >
            {/* 侧栏靠外层 div 占 grid-area，内层 Sidebar 仍是 flex item（撑满高度） */}
            <div className="flex min-h-0 min-w-0 [grid-area:sidebar]">
              <AppSidebar />
            </div>

            <main
              className="relative flex min-h-0 min-w-0 flex-col bg-background [grid-area:main]"
              // 浮层模式下给页面级滚动区（ScrollArea 的 pageScroll 标记）留底部让位（规则在 index.css）
              data-player-bar={playerBarOverlay ? 'overlay' : undefined}
            >
              <AppHeader />
              <div className="flex-1 min-h-0 min-w-0">
                {/* RouteViewTransition 必须排在 outlet 前面：`data-vt` 要在 outlet
                    发起转场之前写好（它自己不发转场，只做标记与开发期断言） */}
                <RouteViewTransition />

                {/* 一级页（含「我的喜欢」）都留在 KeepAlive 缓存里：切回来保留滚动位置与展开态。
                    纯守卫 / 重定向页（登录守卫、一次性跳转、splash）必须用 exclude 排除。

                    上限给到 8：首页 / 搜索等一级页之外，二级页（歌单、专辑、歌手、用户）
                    都是高频来回跳的详情页，5 个槽位会被 LRU 过快淘汰（返回时会丢滚动位置与展开态）。

                    滚动所有权在页面：布局层只给一个定高（h-full 可解析）的挂载点，
                    不提供滚动容器 —— 各页面按自己的结构决定滚什么（见 AGENTS.md §8）。

                    viewTransition：切页走浏览器的双快照转场（而不是瞬时换 DOM）。
                    它与「transition」属性（延迟卸载）是两套机制，不要同时开。 */}
                <KeepAliveRouteOutlet max={8} viewTransition />
              </div>
            </main>

            <PlayerBar
              className={
                playerBarOverlay
                  ? 'z-10 self-end [grid-area:main]'
                  : '[grid-area:bar]'
              }
              floating={playerBarOverlay}
            />
          </div>

          {/* ═══ 板子 B：播放页（挂在布局层，不参与 outlet 换页）═══
              两块板子同时在文档里，各自改透明度就是页面切换。
              路由 /player 只做 URL / 返回键镜像。 */}
          {panelVisible && <PlayerPanel />}

          <QueuePanel />
        </div>
      </SidebarProvider>
    </PageTitleProvider>
  );
}
