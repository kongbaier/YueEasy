import { useEffect, useRef } from 'react';
import KeepAliveRouteOutlet from 'keepalive-for-react-router';
import { useLocation } from 'react-router-dom';
import { cn } from '@/shared/utils/cn';
import {
  PLAYER_PAGE_PATH,
  usePlayerPage,
} from '@/features/player/hooks/usePlayerPage';
import { usePlayerPanelStore } from '@/features/player/stores/playerPanelStore';
import PlayerPanel from '@/features/player/PlayerPanel';
import { SidebarProvider } from '@/shared/ui/sidebar';
import { useFocusNavigation } from '@/shared/hooks/useFocusNavigation';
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
  const appBoardRef = useRef<HTMLDivElement>(null);
  const panelVisible = usePlayerPanelStore((s) => s.phase !== 'closed');
  const { close: closePlayerPage } = usePlayerPage();

  /**
   * 「离开 /player」这一个观察点是**所有出口的兜底**（返回键、侧栏跳转、面板里的
   * 歌手 / 评论用户链接、无歌可播的安全网）：写在这里，主动出口
   * （`usePlayerPage().close()`）与「绕过它」的出口自动一致，见 AGENTS §3。
   *
   * 兜底出口也走 `close()` 这唯一命令：它统一负责全屏恢复、背景页导航和退场受理；
   * 动画控制器只观察相位。这里不再自己调窗口 API 或 `startClosing`，避免网络/链接
   * 跳转和主动按钮走两套时序。
   */
  const wasOnPlayerPage = useRef(onPlayerPage);
  useEffect(() => {
    const store = usePlayerPanelStore.getState();
    const leftPlayerRoute = wasOnPlayerPage.current && !onPlayerPage;
    const leftDuringEntry =
      !onPlayerPage &&
      pathname !== PLAYER_PAGE_PATH &&
      (store.phase === 'opening' || store.phase === 'open');
    if (leftPlayerRoute || leftDuringEntry) void closePlayerPage();
    wasOnPlayerPage.current = onPlayerPage;
  }, [closePlayerPage, onPlayerPage, pathname]);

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
              透明度由播放页转场控制器与面板、封面一起驱动（WAAPI 同一时钟）。
              **必须保持挂载与布局**：封面 FLIP 要按它里面的 40px 瓦片实时量起点 / 终点；
              动画结束后才切 `visibility` + `inert`，稳定打开时不保留整窗合成层。 */}
          <div
            ref={appBoardRef}
            className={cn(
              'relative grid flex-1 overflow-hidden',
              'grid-cols-[auto_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto]',
              // 两块区域模板：侧栏始终在左列；
              // · global：播放栏占满底行（独立一行，不盖内容）；
              // · main：main 与播放栏同占右列全高，播放栏 self-end 叠在 main 底部当浮层
              playerBarOverlay
                ? '[grid-template-areas:"sidebar_main"_"sidebar_main"]'
                : '[grid-template-areas:"sidebar_main"_"bar_bar"]',
            )}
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

                    viewTransition：普通内容页之间仍走浏览器双快照共享元素转场。
                    播放页开合本身是 live 动画；`/player` 镜像导航在面板生命周期内必须
                    关闭快照，否则 240ms 的整窗静态画面会盖住真实退场动画、并额外做
                    两次全窗截图。 */}
                <KeepAliveRouteOutlet
                  max={8}
                  viewTransition={!panelVisible && !onPlayerPage}
                />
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
          {panelVisible && <PlayerPanel appBoardRef={appBoardRef} />}

          <QueuePanel />
        </div>
      </SidebarProvider>
    </PageTitleProvider>
  );
}
