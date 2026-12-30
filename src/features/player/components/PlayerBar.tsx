import {
  ChevronFirst,
  ChevronLast,
  ListMusic,
  Loader2,
  Music,
  Pause,
  Play,
} from 'lucide-react';
import { Fragment } from 'react';
import { Button } from '@/shared/ui/button';
import { FollowTooltip } from '@/features/player/components/FollowTooltip';
import { useMediaSession } from '@/features/player/hooks/useMediaSession';
import { usePlayerKeyboard } from '@/features/player/hooks/usePlayerKeyboard';
import { useProgress } from '@/features/player/hooks/useProgress';
import { usePlayer } from '@/features/player/hooks/usePlayer';
import { formatDuration } from '@/shared/utils/format';
import { cn } from '@/shared/utils/cn';
import { getNcmImageUrl } from '@/shared/utils/image';
import { formatQueueCount } from '@/shared/utils/format';
import { snapToDevicePixel } from '@/shared/utils/snap';
import { useDevicePixelRatio } from '@/shared/hooks/useDevicePixelRatio';
import { usePlayerPage } from '@/features/player/hooks/usePlayerPage';
import { useQueueDrawer } from '@/features/player/hooks/useQueuePanel';
import { preloadPanelCover } from '@/features/player/lib/panel-cover';
import { FmTrashButton } from './FmTrashButton';
import { PlayerContourProgress } from './PlayerContourProgress';
import { RepeatButton } from './RepeatButton';
import { ShuffleButton } from './ShuffleButton';
import { SeekBar } from './SeekBar';
import { VolumeControl } from './VolumeControl';
import { CrossfadeImage } from '@/shared/ui/image';
import { LikeButton } from '@/features/like/components/LikeButton';
import { LyricsToggle } from '@/features/lyrics/components/LyricsToggle';
import { ArtistLink } from '@/features/artist/components/ArtistLink';

const LinearPlayerProgress = () => {
  const { percentage, formatted } = useProgress();
  const { seek, duration } = usePlayer();
  const dpr = useDevicePixelRatio();

  return (
    <SeekBar
      barClassName="w-full h-1 group-hover:h-1.5 bg-surface-hover relative select-none"
      className="absolute w-full -top-1.5 left-0 h-3 cursor-pointer flex items-center group"
      duration={duration}
      onSeek={seek}
      percentage={percentage}
    >
      {({
        displayPercentage,
        barRef,
        barWidth,
        isHovering,
        hoverBarX,
        hoverPercentage,
      }) => {
        // 对齐设备像素网格，消除透明窗口/Mica 合成下的亚像素色散（红色晕染点）
        const snappedWidth = snapToDevicePixel(
          (displayPercentage / 100) * barWidth,
          dpr,
        );
        const hoverTime =
          hoverPercentage !== null && duration > 0
            ? (hoverPercentage / 100) * duration
            : 0;
        return (
          <>
            <div
              className="h-full bg-primary rounded-r-full"
              style={{ width: `${snappedWidth}px` }}
            />
            <FollowTooltip anchorRef={barRef} open={isHovering} x={hoverBarX}>
              <span className="inline-block min-w-[11ch] text-center">
                <span className="text-primary">
                  {formatDuration(hoverTime)}
                </span>
                /{formatted.duration}
              </span>
            </FollowTooltip>
          </>
        );
      }}
    </SeekBar>
  );
};

/** 浮层模式沿胶囊上沿轮廓画进度；全局模式保持直线进度条。 */
const PlayerProgress = ({ floating }: { floating?: boolean }) =>
  floating ? <PlayerContourProgress /> : <LinearPlayerProgress />;

const PlayIcon = ({
  loading,
  playing,
}: {
  loading: boolean;
  playing: boolean;
}) => {
  if (loading) {
    return <Loader2 className="size-4 animate-spin text-primary-foreground" />;
  }
  if (playing) {
    return <Pause className="size-4 text-primary-foreground" />;
  }
  return <Play className="size-4 text-primary-foreground" />;
};

const PlayerControls = () => {
  // 禁用判据用 isPlayable（transport 当前曲 || 队列非空），不用 currentTrack：
  // 空队列追加歌曲后 index 已是 0、可直接起播，但 transport 还没写入 currentTrack。
  const { togglePlay, next, prev, playing, loading, isPlayable, canPrev } =
    usePlayer();
  return (
    <article className="flex items-center gap-x-3 @[620px]:gap-x-6">
      <section className="flex items-center gap-x-1">
        <RepeatButton />
      </section>
      <section
        className={cn(
          'flex text-4xl gap-x-3 justify-center items-center-safe transition-opacity duration-300',
          !isPlayable && 'opacity-30 pointer-events-none',
        )}
      >
        <Button
          className="text-foreground hover:bg-transparent hover:text-primary"
          disabled={!canPrev}
          onClick={prev}
          size="icon"
          variant="ghost"
        >
          <ChevronFirst className="size-4.5" />
        </Button>

        <Button
          className="relative w-14 h-9 bg-primary rounded-full flex justify-center items-center focus:outline-none"
          disabled={loading}
          onClick={togglePlay}
          type="button"
        >
          <PlayIcon loading={loading} playing={playing} />
        </Button>

        <Button
          className="text-foreground hover:bg-transparent hover:text-primary"
          onClick={next}
          size="icon"
          variant="ghost"
        >
          <ChevronLast className="size-4.5" />
        </Button>
      </section>
      {/* 窄容器（侧栏展开 + 小窗口）时让出宽度给歌曲信息：容器查询以播放栏自身宽度为准 */}
      <section className="hidden items-center @[620px]:flex">
        <VolumeControl />
      </section>
    </article>
  );
};

const PlayerInfo = ({ floating }: { floating?: boolean }) => {
  const { currentTrack, qualityLabel, qualityHint, qualityDowngraded } =
    usePlayer();
  const { open: openPlayerPage } = usePlayerPage();
  // 浮层（胶囊）模式下封面用圆形，其余模式保持方角卡片
  const coverRadius = floating ? 'rounded-full' : 'rounded-md';

  return (
    <div className="flex-1 min-w-0 relative flex items-center">
      <div
        className={cn(
          'flex items-center gap-3 transition-all duration-300',
          !currentTrack
            ? 'opacity-100'
            : 'opacity-0 pointer-events-none absolute inset-0',
        )}
      >
        <div
          className={cn(
            'flex items-center justify-center size-10 shrink-0 bg-accent/40 ring-1 ring-border/40',
            coverRadius,
          )}
        >
          <Music className="size-4 text-muted-foreground/60" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-muted-foreground/70">
            暂无歌曲
          </p>
          <p className="truncate text-xs text-muted-foreground/50">
            听听音乐吧
          </p>
        </div>
      </div>

      <div
        className={cn(
          'flex items-center gap-3 min-w-0 transition-all duration-300',
          currentTrack
            ? 'opacity-100'
            : 'opacity-0 pointer-events-none absolute inset-0',
        )}
      >
        <Button
          // 这块 40px 的封面是「板子 B」里封面的 FLIP 起点/终点：面板按它实时量 rect
          // （标记名见 features/player/constants.ts 的 COVER_ANCHOR_ATTR）
          data-player-cover
          className={cn(
            'size-10 shrink-0 transition-colors',
            'transition-transform duration-100 hover:brightness-105 hover:scale-110',
            // 浮层（圆形封面）用中心缩放；全局保持左下角锚点
            floating ? 'origin-center' : 'origin-bottom-left',
            // 封面瓦片的基色必须中性：默认 variant 是 bg-primary，而封面层（CrossfadeImage 的
            // 骨架 / 无封面兜底 div）都是半透明的 —— 主色会透上来。删掉最后一首时封面层先卸载、
            // 外层 300ms 淡出，于是变成 cover → 主色 → 半灰三段跳；直接给中性灰瓦片后是 cover → 灰。
            // 基色与左侧空态占位瓦片（bg-accent/40）一致，切换时瓦片不再变色。
            'p-0 border-none bg-accent/40 hover:bg-accent/40',
            coverRadius,
          )}
          // 指针进来就把播放页那张大图解码好：面板的 640 与这里的 50 是两个 URL，
          // 等面板挂载再解会撞在封面飞行里（见 preloadPanelCover）
          onPointerEnter={() => preloadPanelCover(currentTrack?.album.picUrl)}
          onClick={openPlayerPage}
          type="button"
        >
          {currentTrack?.album.picUrl ? (
            // 50px 缩略图：要换源淡出、不要光晕，直接用 CrossfadeImage 基元
            <CrossfadeImage
              containerClassName={cn('size-full', coverRadius)}
              alt={currentTrack.album.name}
              src={getNcmImageUrl(currentTrack.album.picUrl, 50)}
            />
          ) : (
            <div
              className={cn(
                'flex items-center justify-center size-full',
                coverRadius,
              )}
            >
              <Music className="size-4 text-muted-foreground/60" />
            </div>
          )}
        </Button>
        <div className="min-w-0">
          {/* 音质徽标 = 服务端**实际给出**的档位（非 VIP 请求无损会被降级成极高） */}
          <p className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
            <span className="truncate">{currentTrack?.name ?? ''}</span>
            {currentTrack && qualityLabel && (
              <span
                className={cn(
                  'shrink-0 rounded-sm px-1 text-[10px] leading-4 font-medium ring-1',
                  // 降级（无权限 / 该曲无此档）用灰色：不抢主色，也不假装是「请求的档位」
                  qualityDowngraded
                    ? 'text-muted-foreground ring-border/60'
                    : 'text-primary ring-primary/40',
                )}
                title={qualityHint}
              >
                {qualityLabel}
              </span>
            )}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {currentTrack?.artists && currentTrack.artists.length > 0
              ? currentTrack.artists.map((artist, i) => (
                  <Fragment key={artist.id > 0 ? artist.id : artist.name}>
                    {i > 0 && '/'}
                    <ArtistLink artist={artist} />
                  </Fragment>
                ))
              : ' '}
          </p>
        </div>
      </div>
    </div>
  );
};

const PlayerMenu = () => {
  const { currentTrack, queueLength, isFm } = usePlayer();
  const { toggle: toggleQueuePanel } = useQueueDrawer();

  return (
    <div className="flex-1 flex items-center justify-end gap-1 lg:gap-2">
      <LikeButton iconSize={4.5} track={currentTrack} />

      <ShuffleButton iconSize={4.5} />

      <LyricsToggle />

      {/* 漫游没有播放列表（流式推荐，不是用户排的列表）→ 队列按钮换成「不感兴趣」 */}
      {isFm ? (
        <FmTrashButton />
      ) : (
        <Button
          className="text-foreground hover:bg-transparent hover:text-primary"
          onClick={toggleQueuePanel}
          size="icon"
          variant="ghost"
        >
          <span className="relative">
            <ListMusic className="size-4.5" />
            {queueLength > 0 && (
              <span className="absolute -top-1 -right-1.5 text-[9px] font-medium tabular-nums">
                {formatQueueCount(queueLength)}
              </span>
            )}
          </span>
        </Button>
      )}
    </div>
  );
};

export const PlayerBar = ({
  className,
  floating = false,
}: {
  className?: string;
  /** 浮层模式（主体展示）：叠在 main 底部并开启高斯模糊背景 */
  floating?: boolean;
}) => {
  usePlayerKeyboard();
  useMediaSession();
  return (
    <div
      className={cn(
        'relative h-(--player-bar-height) @container px-4 flex items-center justify-between',
        floating &&
          'my-2 mx-4 rounded-full border border-border/40 bg-card/85 shadow-lg backdrop-blur-xl',
        className,
      )}
      data-focus-zone
    >
      <PlayerProgress floating={floating} />

      <PlayerInfo floating={floating} />

      <PlayerControls />

      <PlayerMenu />
    </div>
  );
};
