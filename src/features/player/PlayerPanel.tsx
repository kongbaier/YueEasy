import { ChevronDown, Maximize, Minimize } from 'lucide-react';
import React, { Activity, Fragment, useState } from 'react';
import { usePlayerPage } from './hooks/usePlayerPage';
import { usePlayerPanelTransition } from './hooks/usePlayerPanelTransition';
import { WindowControls } from '@/shared/components/WindowControls';
import { useWindowState } from '@/shared/hooks/useWindowState';
import { Cover } from '@/shared/ui/image';
import type { Track } from '@/shared/types/player';
import { cn } from '@/shared/utils/cn';
import { getNcmImageUrl } from '@/shared/utils/image';
import { Lyrics } from '@/features/lyrics/components/Lyrics';
import { PANEL_COVER_SIZE } from './constants';
import { PlayerPageComments } from './components/PlayerPageComments';
import { PlayerPageControls } from './components/PlayerPageControls';
import { PlayerPageProgress } from './components/PlayerPageProgress';
import { PlayerPageQueue } from './components/PlayerPageQueue';
import { PlayerPageVolume } from './components/PlayerPageVolume';
import { AspectFit } from '@/shared/ui/aspect-fit';
import { usePlayer } from '@/features/player/hooks/usePlayer';
import { PlayerMenu } from './components/PlayerMenu';
import { ArtistLink } from '@/features/artist/components/ArtistLink';

const tabs = [
  { key: 'queue', label: '队列', component: PlayerPageQueue },
  { key: 'comments', label: '评论', component: PlayerPageComments },
  { key: 'lyrics', label: '歌词', component: Lyrics },
] as const;

export type TabKeys = (typeof tabs)[number]['key'];

/**
 * 播放页面板 —— 挂在布局层的**第二块板子**（不是路由页）。
 *
 * 两块板子同时活着，各自改透明度就是页面切换：应用那块由 `AppLayout` 按
 * `phase` 淡出，这块淡入；同时封面用 live FLIP 从播放栏飞过来。
 *
 * 这里**只做呈现**：开合的编排（量封面、跑动画、进场跑完再导航、退场跑完再卸下）
 * 全在 `usePlayerPanelTransition` —— 组件不再持有 effect 编排，也就不会出现
 * 「effect 里顺手导航」那种依赖 React 清理语义的时序。
 */
export default function PlayerPanel({
  appBoardRef,
}: {
  /** 下面那块应用板；由同一转场控制器驱动透明度，组件自己不再持有 CSS transition。 */
  appBoardRef: React.RefObject<HTMLDivElement | null>;
}) {
  const { currentTrack, isFm } = usePlayer();
  const { close } = usePlayerPage();
  const { panelRef, coverRef } = usePlayerPanelTransition(appBoardRef);
  const [showTab, setShowTab] = useState<TabKeys>('lyrics');

  /**
   * 漫游没有「播放列表」：面板常驻（KeepAlive 式），停在上次的「队列」页签然后
   * 进入漫游的路径是真实存在的（先开面板看队列 → 关面板 → home 点漫游卡 → 面板再开）。
   * 所以状态照样保留，只在渲染时按来源收窄 —— 不在 effect 里回写 state。
   */
  const activeTab: TabKeys = isFm && showTab === 'queue' ? 'lyrics' : showTab;

  const changeShowTab = (tab: TabKeys) => {
    setShowTab(tab);
  };

  const handleBack = () => close();

  return (
    /* 板子 B：两块 live 板子里的上面那块。
       - `fixed inset-0 z-40`：盖住整窗（队列抽屉 z-50 在它之上）；
       - 透明度由统一的 WAAPI 控制器改，和应用板共用同一时钟与镜像曲线；
       - 半透明底色只是为了透出窗口材质，与转场机制无关：这里是 live 交叉淡变，
         不经过任何快照，面板透明与否都成立。 */
    <div
      className="fixed inset-0 z-40 flex flex-col"
      data-focus-layer
      ref={panelRef}
      // 首帧就透明：动画是 live 的，等 effect 里再置 0 会先闪一帧完整面板。
      // React 的 style diff 只写变化过的键，之后的 imperative 动画不会被它重置。
      style={{ opacity: 0 }}
    >
      <PlayerHeader handleBack={handleBack} />

      <div className="relative flex-1 min-h-0 grid grid-cols-[1fr_1fr]">
        <div
          className={cn(
            'col-span-1 justify-self-center min-h-0',
            'pb-4 gap-2 px-4',
            'flex flex-col justify-around',
            'w-4/5 max-w-md',
            'overflow-x-visible',
          )}
          data-focus-zone
        >
          {currentTrack && (
            <React.Fragment>
              <PlayerTitle currentTrack={currentTrack} />
              <PlayerCover coverRef={coverRef} currentTrack={currentTrack} />
              <PlayerPageProgress />
              <PlayerPageControls />
              <PlayerPageVolume />
              <PlayerMenu changeShowTab={changeShowTab} tabKey={activeTab} />
            </React.Fragment>
          )}
        </div>

        <div className="col-span-1 min-h-0 min-w-0" data-focus-zone>
          {tabs.map((tab) => {
            return (
              <Activity
                key={tab.key}
                mode={tab.key === activeTab ? 'visible' : 'hidden'}
              >
                <tab.component />
              </Activity>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const PlayerHeader = ({ handleBack }: { handleBack: () => void }) => {
  const { state, toggleFullscreen } = useWindowState();

  return (
    <header
      className="h-12 flex items-center shrink-0"
      data-drag-region
      data-focus-zone
    >
      {/*
        返回键始终存在：全屏下它一步完成「退出全屏 + 收起播放页」，
        策略在 `usePlayerPage().close()` 根部（不在 JSX 里按全屏态隐藏按钮）。
      */}
      <button
        className="flex items-center justify-center size-8 rounded-md ml-2 hover:bg-accent"
        onClick={handleBack}
        title="收起播放页"
        type="button"
      >
        <ChevronDown className="size-5" />
      </button>

      <div className="ml-auto flex items-center">
        <button
          className="size-12 text-foreground flex items-center justify-center rounded-none hover:bg-gray-500/20"
          onClick={toggleFullscreen}
          type="button"
          title={state === 'fullscreen' ? '退出全屏' : '全屏'}
        >
          {state === 'fullscreen' ? (
            <Minimize className="size-4" />
          ) : (
            <Maximize className="size-4" />
          )}
        </button>
        {state !== 'fullscreen' && <WindowControls />}
      </div>
    </header>
  );
};

const PlayerTitle = ({ currentTrack }: { currentTrack: Track }) => {
  return (
    <div className="h-14">
      <h1 className="text-xl font-semibold text-foreground truncate">
        {currentTrack.name}
      </h1>
      <p className="text-sm text-muted-foreground mt-1 truncate">
        {currentTrack.artists?.map((artist, i) => (
          <Fragment key={artist.id > 0 ? artist.id : artist.name}>
            {i > 0 && ' / '}
            {/* 播放页是路由：点歌手直接跳走；面板挂在布局层不会跟着换页消失，
                离开 /player 时由布局层统一「收全屏 + 面板退场」（见 AppLayout） */}
            <ArtistLink artist={artist} />
          </Fragment>
        ))}
      </p>
    </div>
  );
};

const PlayerCover = ({
  currentTrack,
  coverRef,
}: {
  currentTrack: Track;
  coverRef: React.RefObject<HTMLDivElement | null>;
}) => {
  // 显示区约 448px（max-w-md），640 足够覆盖高 DPR，避免解码原始大图
  const picUrl = getNcmImageUrl(currentTrack?.album?.picUrl, PANEL_COVER_SIZE);

  return (
    <AspectFit ratio={1}>
      <div className="size-full" ref={coverRef}>
        <Cover
          alt={currentTrack.album.name}
          className="size-full"
          foregroundClassName="rounded-lg border-[0.5px] border-border"
          src={picUrl}
        />
      </div>
    </AspectFit>
  );
};
