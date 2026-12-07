import { Disc3, Loader2, LogOut, Mic2, Pause, Play, Radio } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useContainerWidth } from '@/shared/hooks/useContainerWidth';
import { ParallaxCarousel } from '@/shared/ui/carousel';
import { Skeleton } from '@/shared/ui/skeleton';
import { Button } from '@/shared/ui/button';
import { CrossfadeImage, DecodedImage } from '@/shared/ui/image';
import { getNcmImageUrl } from '@/shared/utils/image';
import { useCoverPan } from '../hooks/useCoverPan';
import { useFmCardViewModel } from '../hooks/useFmCardViewModel';
import { useNewAlbumsCardViewModel } from '../hooks/useNewAlbumsCardViewModel';
import { useTopArtistsCardViewModel } from '../hooks/useTopArtistsCardViewModel';
import { useQuery } from '@tanstack/react-query';
import { getBanners } from '../home-service';
import type { Banner as BannerModel } from '@/shared/types/uiModels';

const WIDE_BREAKPOINT = 672; // 与 CSS @min-2xl: 对齐（64rem = 1024px，按默认 16px 根字号）

/**
 * 卡片 hover 的「提亮」叠层。
 *
 * 之前用的是 `hover:brightness-110`（`filter`）：滤镜会让元素脱离合成快路径，
 * 300ms 过渡里**每一帧都要重算整块卡片的亮度**（卡片面积 ≈ 400×220，DPR 2 下
 * 每帧重绘一块大图并重新上传纹理），首次 hover 还要现建滤镜层 —— 典型「hover 一下就卡一帧」。
 * 改成白色叠加层的不透明度过渡：**纯合成**，只在首帧绘制一次。
 * 叠层盖在所有内容之上（与原亮度滤镜的影响范围一致），但 `pointer-events-none` 不挡交互。
 */
const CardHoverLight = () => (
  <div
    aria-hidden
    className="pointer-events-none absolute inset-0 bg-white opacity-0 transition-opacity duration-300 group-hover:opacity-10"
  />
);

/** 卡片请求期的骨架外壳：与真实卡片同形，切换时布局不跳。 */
const CardSkeleton = ({ className = 'col-span-1' }: { className?: string }) => (
  <div
    className={`row-span-1 ${className} relative rounded-xl shadow-lg dark:shadow-none dark:ring-1 dark:ring-white/10`}
  >
    <Skeleton className="absolute inset-0 rounded-xl" shimmer />
  </div>
);

/**
 * Banner → 站内路由。只处理能落到二级页的目标类型：
 * 10=专辑、1000=歌单；歌曲（1）/ MV（1004）/ 广告不在站内页面体系里，返回 null 保持不可点。
 */
const bannerRoute = (banner: BannerModel): string | null => {
  if (banner.targetId == null) return null;
  if (banner.targetType === 10) return `/album/${banner.targetId}`;
  if (banner.targetType === 1000) return `/playlist/${banner.targetId}`;
  return null;
};

const BannerCarousel = () => {
  const navigate = useNavigate();
  // useQuery 而非 useSuspenseQuery：本组件上方没有 Suspense 边界，挂起会扣住整个
  // 首页（且单块失败会直接炸掉整棵树），这里自己拿 loading/error 做区块级降级。
  const {
    data: banners,
    isPending,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['home_carousel'],
    queryFn: getBanners,
  });

  // 请求期骨架与 FmCard / RadarCard 同形：一整块 shimmer，切到内容时布局不跳
  if (isPending) {
    return <Skeleton className="absolute inset-0 rounded-xl" shimmer />;
  }

  // 失败：静默占位块（不伪装成加载中，也不让整页崩掉），给一个就地重试的口子
  if (isError) {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-xl bg-muted">
        <p className="text-xs text-muted-foreground">横幅加载失败</p>
        <Button
          className="text-muted-foreground"
          onClick={() => refetch()}
          size="sm"
          variant="link"
        >
          重试
        </Button>
      </div>
    );
  }

  // 请求成功但无数据：留空（区块尺寸由外层网格保持）
  if (!banners || banners.length === 0) return null;

  return (
    <ParallaxCarousel
      className="relative rounded-xl size-full overflow-hidden shadow-lg dark:shadow-none ring-1 ring-gray-300 dark:ring-white/10"
      getKey={(item, index) => `${index}-${item.bigImageUrl}`}
      items={banners}
    >
      {(banner) => {
        const to = bannerRoute(banner);
        return (
          <div
            aria-label={to ? banner.typeTitle : undefined}
            className={
              to ? 'absolute inset-0 cursor-pointer' : 'absolute inset-0'
            }
            onClick={to ? () => navigate(to) : undefined}
            onKeyDown={
              to
                ? (e) => {
                    // 只认回车：空格是全站播放/暂停热键，不激活控件
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      navigate(to);
                    }
                  }
                : undefined
            }
            role={to ? 'button' : undefined}
            // 不可跳转的横幅（歌曲 / MV / 广告）不占焦点位，避免 Tab 落在空点击面上
            tabIndex={to ? 0 : undefined}
          >
            <DecodedImage
              alt={banner.typeTitle}
              className="size-full object-cover"
              containerClassName="absolute inset-0"
              decoding="async"
              lazy
              // 横幅原图通常是 1920×1080 起步（部分 3000+）：直接挂 URL 等于给每屏都留一张
              // 全尺寸解码位图 + 全尺寸纹理。按卡片实际渲染尺寸（9:5，窗口再宽也到不了 1280）
              // 限宽，和 FM / 新碟 / 歌手卡用 640 是同一个道理。
              src={getNcmImageUrl(banner.bigImageUrl, 1280, 712)}
            />
            <div className="absolute right-3 top-3 drop-shadow-2xl text-xs bg-background rounded-sm px-1 py-0.5">
              {banner.typeTitle}
            </div>
          </div>
        );
      }}
    </ParallaxCarousel>
  );
};

const FmCard = () => {
  const {
    isFm,
    playing,
    hasFmStream,
    displaySong,
    showFmSkeleton,
    pending,
    exiting,
    startFm,
    exitFm,
    isLoading,
  } = useFmCardViewModel();
  const coverUrl = displaySong?.album?.picUrl;
  const songName = displaySong?.name;
  const artistNames = displaySong?.artists?.map((a) => a.name).join(' / ');
  // 按钮是「漫游传输控制」：只跟真实播放态走（不是「漫游中」就一直显示暂停）
  const fmPlaying = isFm && playing;
  // 卡片上的动作文案：按「当前是否在漫游 / 有没有可恢复的漫游流」分三档
  const actionLabel = isFm
    ? fmPlaying
      ? '暂停私人漫游'
      : '继续私人漫游'
    : hasFmStream
      ? '继续私人漫游'
      : '开始私人漫游';

  /**
   * 封面「扫描」：方形封面按卡片宽度整幅铺开，再纵向匀速地从顶部扫到底部、再从底部扫回来，
   * 无休止地来回（卡片是长条，`object-cover` 只能看到中间一条，永远看不全整张图）。
   *
   * 起跑时机：换歌 → 先停住并回到顶部，等新图**解码完 + 交叉淡出跑完**（`onSettled`）
   * 才从顶部开跑；否则新图淡进来的时候已经在半路上了。
   */
  const coverSrc = coverUrl ? getNcmImageUrl(coverUrl, 640) : undefined;
  const [settledCover, setSettledCover] = useState<string>();
  const [coverSeed, setCoverSeed] = useState(coverSrc);
  if (coverSeed !== coverSrc) {
    // 换图（含首次出图）→ 清掉「已就位」，等 CrossfadeImage 通知淡入完成再起跑
    setCoverSeed(coverSrc);
    setSettledCover(undefined);
  }
  const { clipRef: coverClipRef, panRef: coverPanRef } = useCoverPan(
    coverSrc,
    settledCover,
  );

  if (isLoading) return <CardSkeleton className="col-span-2" />;

  return (
    <div
      className="row-span-1 col-span-2 group relative overflow-hidden rounded-xl shadow-lg dark:shadow-none dark:ring-1 dark:ring-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      onClick={() => startFm(true)}
      onKeyDown={(e) => {
        // 只认回车：空格是全站播放/暂停热键，不激活控件
        if (e.key === 'Enter') {
          e.preventDefault();
          startFm(true);
        }
      }}
      // 整卡是一个条目（不是区域内的包裹层）：卡内播放键仍是子条目
      data-focus-item
      role="button"
      tabIndex={0}
    >
      {showFmSkeleton ? (
        <Skeleton className="absolute inset-0 rounded-xl" shimmer />
      ) : (
        <>
          {coverUrl ? (
            <>
              {/* 方形封面铺满卡片宽度（高度 ≈ 卡片高的 2.4 倍），纵向溢出部分由
                  `useCoverPan` 在裁切窗口里平移着「扫」过去 —— 高度不被压缩，所以能看全整张图。 */}
              <div
                className="absolute inset-0 overflow-hidden"
                ref={coverClipRef}
              >
                <div
                  // `min-h-full` 是安全网：万一卡片比图还高（布局改了长宽比），图就拉满卡片
                  // 而不是在下方留空；那种情况下 `overflow <= 0`，不扫，回到原来的裁切观感
                  className="absolute inset-x-0 top-0 aspect-square min-h-full"
                  ref={coverPanRef}
                >
                  {/* 换源仍然交叉淡出（同 Cover / 播放栏缩略图）；淡完之后才通知扫描起跑 */}
                  <CrossfadeImage
                    alt={songName ?? '私人漫游'}
                    decoding="async"
                    onSettled={setSettledCover}
                    src={getNcmImageUrl(coverUrl, 640)}
                  />
                </div>
              </div>
              {/* 底部 40% 高度遮罩：mask 纵向渐变让文字区颜色渐隐（去掉 backdrop-blur，省一块常驻 GPU 合成层） */}
              <div className="absolute bottom-0 left-0 right-0 h-[40%] bg-linear-to-t from-black/80 via-black/40 to-transparent mask-[linear-gradient(to_top,black,transparent)] mask-size-[100%_100%]" />
            </>
          ) : (
            <>
              {/* 无封面兜底：暖棕红渐变 + 品牌红辉光 + Radio 水印 */}
              <div className="absolute inset-0 bg-linear-to-br from-[#431611] via-[#6b2419] to-[#260a08]" />
              <div className="absolute -top-12 -right-6 size-52 rounded-full bg-primary/30 blur-3xl transition-colors duration-300 group-hover:bg-primary/45" />
              <Radio
                className="absolute -bottom-4 -left-4 size-28 text-white/5"
                strokeWidth={1}
              />
            </>
          )}

          {!coverUrl && (
            <div className="relative flex h-full flex-col items-center justify-center gap-1.5 px-4">
              <h3 className="text-base font-semibold tracking-wide text-white">
                私人漫游
              </h3>
              <p className="text-xs text-white/60">
                {isFm
                  ? playing
                    ? '正在为你播放…'
                    : '已暂停'
                  : hasFmStream
                    ? '点击继续上次的漫游'
                    : '为你持续推荐喜欢的音乐'}
              </p>
            </div>
          )}

          {coverUrl && (
            <div
              className={`absolute left-3 bottom-3 min-w-0 ${isFm ? 'right-24' : 'right-16'}`}
            >
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-white/60">
                <Radio className="size-3" />
                私人漫游
              </span>
              <p className="mt-0.5 truncate text-sm font-semibold text-white">
                {songName}
              </p>
              <p className="truncate text-xs font-normal text-white/70">
                {artistNames}
              </p>
            </div>
          )}

          {/* 右下角：漫游中多一枚「退出私人漫游」的安静小圆钮，在播放键左边；
              两者都不导航（导航归整卡点击）。 */}
          <div className="absolute right-3 bottom-3 flex items-center gap-2">
            {isFm && (
              <button
                aria-label="退出私人漫游"
                className="flex size-8 items-center justify-center rounded-full bg-white/20 text-white/90 ring-1 ring-white/25 backdrop-blur-md transition-colors hover:bg-white/30 hover:text-white disabled:pointer-events-none disabled:opacity-50"
                disabled={exiting || pending}
                onClick={(e) => {
                  e.stopPropagation();
                  // 只切内容源（漫游流留着，下次接着听），不导航
                  void exitFm();
                }}
                title="退出私人漫游"
                type="button"
              >
                {exiting ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <LogOut className="size-4" strokeWidth={1.8} />
                )}
              </button>
            )}

            {/* 播放键：**直接播放 / 暂停，不导航** */}
            <button
              aria-label={actionLabel}
              className="flex size-10 md:size-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/40 ring-1 ring-white/20 transition-transform duration-200 hover:scale-110 active:scale-95 disabled:pointer-events-none disabled:opacity-70"
              disabled={pending || exiting}
              onClick={(e) => {
                e.stopPropagation();
                // false = 不进入播放页：漫游中即暂停 / 继续，未进入时即开始漫游
                startFm(false);
              }}
              title={actionLabel}
              type="button"
            >
              {pending ? (
                <Loader2 className="size-5 animate-spin" />
              ) : fmPlaying ? (
                <Pause className="size-5 fill-current" />
              ) : (
                <Play className="ml-0.5 size-5 fill-current" />
              )}
            </button>
          </div>

          {(isFm || hasFmStream) && (
            <span className="absolute right-2 top-2 flex items-center gap-1.5 rounded-full bg-black/40 px-2 py-0.5 text-[10px] font-medium text-white/80 backdrop-blur-sm">
              <span
                className={
                  fmPlaying
                    ? 'size-1.5 animate-pulse rounded-full bg-primary'
                    : 'size-1.5 rounded-full bg-white/40'
                }
              />
              {isFm ? (playing ? '播放中' : '已暂停') : '上次播放'}
            </span>
          )}
          <CardHoverLight />
        </>
      )}
    </div>
  );
};

interface InfoCardProps {
  /** 主图（专辑封面 / 歌手头像）；缺省时走渐变兜底 */
  coverUrl?: string;
  /** 左上角标：图标 + 文案 */
  label: string;
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  /** 无主图时的兜底底色 + 水印图标 */
  fallbackClassName: string;
  watermark: LucideIcon;
  /** 点击 / Enter 激活；为空表示纯展示（不进 Tab 序列，也不留假点击面） */
  onActivate?: () => void;
}

/**
 * 右列 1×1 信息卡（新碟 / 热门歌手）共用的外壳：主图 + 底部遮罩 + 角标 + 标题。
 * 只做呈现——取数在各自 viewmodel，跳转也由 viewmodel 的 `goXxx` 传进来。
 */
const InfoCard = ({
  coverUrl,
  label,
  icon: Icon,
  title,
  subtitle,
  fallbackClassName,
  watermark: Watermark,
  onActivate,
}: InfoCardProps) => {
  const activate = onActivate
    ? {
        onClick: onActivate,
        onKeyDown: (e: React.KeyboardEvent) => {
          // 只认回车：空格是全站播放/暂停热键，不激活控件
          if (e.key === 'Enter') {
            e.preventDefault();
            onActivate();
          }
        },
        role: 'button' as const,
        tabIndex: 0,
        'data-focus-item': true,
      }
    : {};

  return (
    <div
      className="row-span-1 col-span-1 group relative overflow-hidden rounded-xl shadow-lg dark:shadow-none dark:ring-1 dark:ring-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      {...activate}
    >
      {coverUrl ? (
        <>
          <DecodedImage
            alt={title}
            className="size-full object-cover"
            containerClassName="absolute inset-0"
            decoding="async"
            src={getNcmImageUrl(coverUrl, 640)}
          />
          {/* 同 FM 卡：去掉 backdrop-blur，省一块常驻 GPU 合成层 */}
          <div className="absolute bottom-0 left-0 right-0 h-[45%] bg-linear-to-t from-black/80 via-black/40 to-transparent mask-[linear-gradient(to_top,black,transparent)] mask-size-[100%_100%]" />
        </>
      ) : (
        <>
          <div className={`absolute inset-0 ${fallbackClassName}`} />
          <div className="absolute -top-10 -right-4 size-40 rounded-full bg-primary/25 blur-3xl transition-colors duration-300 group-hover:bg-primary/40" />
          <Watermark
            className="absolute -bottom-3 -left-3 size-24 text-white/5"
            strokeWidth={1}
          />
        </>
      )}

      <div className="absolute left-3 bottom-3 right-3 min-w-0">
        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-white/60">
          <Icon className="size-3" />
          {label}
        </span>
        <p className="mt-0.5 truncate text-sm font-semibold text-white">
          {title}
        </p>
        {subtitle && (
          <p className="truncate text-xs font-normal text-white/70">
            {subtitle}
          </p>
        )}
      </div>

      <CardHoverLight />
    </div>
  );
};

// 新碟上架：公开接口（未登录也有内容），只展示最新一张，点击进专辑页
const NewAlbumCard = () => {
  const { album, isPending, isError, refetch, goAlbum } =
    useNewAlbumsCardViewModel();

  if (isPending) return <CardSkeleton />;

  // 失败给一个就地重试的落点；空数据只展示角标与渐变底，不留假点击面
  const onActivate = album ? goAlbum : isError ? refetch : undefined;

  return (
    <InfoCard
      coverUrl={album?.picUrl}
      fallbackClassName="bg-linear-to-br from-[#2b1a4d] via-[#3d2570] to-[#140d24]"
      icon={Disc3}
      label="新碟上架"
      onActivate={onActivate}
      subtitle={
        album?.artist?.name ?? (isError ? '加载失败，点击重试' : '暂无新碟')
      }
      title={album?.name ?? '新碟上架'}
      watermark={Disc3}
    />
  );
};

// 热门歌手：公开接口；副标题用实体里现成的专辑数 / 单曲数，点击进歌手页
const TopArtistCard = () => {
  const { artist, subtitle, isPending, isError, refetch, goArtist } =
    useTopArtistsCardViewModel();

  if (isPending) return <CardSkeleton />;

  const onActivate = artist ? goArtist : isError ? refetch : undefined;

  return (
    <InfoCard
      coverUrl={artist?.picUrl}
      fallbackClassName="bg-linear-to-br from-[#0f3026] via-[#12594a] to-[#061a15]"
      icon={Mic2}
      label="热门歌手"
      onActivate={onActivate}
      subtitle={artist ? subtitle : isError ? '加载失败，点击重试' : '暂无数据'}
      title={artist?.name ?? '热门歌手'}
      watermark={Mic2}
    />
  );
};

export const Banner = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  // 容器宽度断点，与 CSS @[64rem]: 对齐（1024px）
  const isWide = useContainerWidth(containerRef) >= WIDE_BREAKPOINT;

  return (
    <div ref={containerRef} className="@container">
      <div
        className="w-full grid grid-rows-2 grid-cols-5 aspect-9/5 @min-2xl:aspect-3/1 gap-2 @min-2xl:gap-3 @min-3xl:gap-4"
        data-focus-zone
      >
        <div className="row-span-2 col-span-5 @min-2xl:col-span-3 relative">
          <BannerCarousel />
        </div>

        {isWide && (
          <React.Fragment>
            <FmCard />
            <NewAlbumCard />
            <TopArtistCard />
          </React.Fragment>
        )}
      </div>
    </div>
  );
};
