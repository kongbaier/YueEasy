import { useCallback, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePlayerStore } from '@/features/player/stores/playerStore';
import { useQueueStore } from '@/features/player/stores/queueStore';
import { playerService } from '@/features/player/services/PlayerService';
import { queueItemToSong } from '@/shared/utils/mappers';
import {
  selectIsLoggedIn,
  useAuthStore,
} from '@/features/auth/stores/authStore';
import { useLoginModal } from '@/features/auth/stores/loginModalStore';
import { usePlayerPage } from '@/features/player/hooks/usePlayerPage';
import { toast } from '@/shared/lib/toast';
import { getPersonalFmPreview } from '../home-service';

/**
 * 私人漫游卡片 viewmodel：组合预请求候选歌 + queue store 的 setContentSource / MirrorStore 的内容来源。
 * 只订阅 store / hook，组件不再直接触碰它们。
 */
export function useFmCardViewModel() {
  // 内容来源（FM 标志）在低频 queue store；setContentSource / currentTrack 在 player store。
  const isFm = useQueueStore((s) => s.contentSource === 'personal_fm');
  const setContentSource = playerService.setContentSource;
  const currentTrackRaw = usePlayerStore((s) => s.currentTrack);
  const currentTrack = currentTrackRaw
    ? queueItemToSong(currentTrackRaw)
    : null;
  // 卡片上的播放键是「漫游传输控制」而不是「打开页面」：图标与文案跟实际播放态同步
  // （暂停中回 home 看到的就是播放键）。只订阅 playing 这一枚字段，不吃 60fps 进度。
  const playing = usePlayerStore((s) => s.playing);
  const isLoggedIn = useAuthStore(selectIsLoggedIn);
  const setLoginModalOpen = useLoginModal((s) => s.setOpen);
  const { open: openPlayerPage } = usePlayerPage();
  const [pending, setPending] = useState(false);
  // 退出漫游自己一枚忙碌位：两个按钮各自转圈，不互相点亮
  const [exiting, setExiting] = useState(false);
  const queryClient = useQueryClient();

  /**
   * 漫游流自己的位置（`contentSource` 无关）。
   * 漫游是独立模块：退出到用户队列后它不消失，再进来就是从这里继续 ——
   * 所以卡片在「不在漫游」时也展示它，保证「卡片上的歌 = 进漫游第一首播的歌」。
   */
  const fmTrackRaw = useQueueStore((s) => s.fmTrack);
  const fmTrack = useMemo(
    () => (fmTrackRaw ? queueItemToSong(fmTrackRaw) : null),
    [fmTrackRaw],
  );
  const hasFmStream = fmTrackRaw != null;

  // 进入 home 页即预请求整批候选歌（仅登录、未在播放漫游、且还没漫游流时）。
  // 已有漫游流 → 不再调 `/personal/fm`：卡片展示的是「上次播放到哪首」，
  // 进入漫游只是恢复它（再取一批就是用户说的「退出后再进又换歌」）。
  const {
    data: previewSongs,
    isFetching: previewFetching,
    isLoading,
  } = useQuery({
    queryKey: ['personal-fm', 'preview'],
    queryFn: getPersonalFmPreview,
    enabled: isLoggedIn && !isFm && !hasFmStream,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  const preview = previewSongs?.[0] ?? null;

  // 封面来源：正在漫游 → transport 当前曲（尚未装载时退回流的位置，避免进场瞬间空一帧）；
  // 有漫游流但不在漫游 → 流的位置（恢复目标）；都没有 → 预请求的候选歌
  const displaySong = isFm ? (currentTrack ?? fmTrack) : (fmTrack ?? preview);

  // 候选仍在请求中且尚无内容时，先展示与 banner 一致的 shimmer 骨架
  const showFmSkeleton =
    isLoggedIn && !isFm && !hasFmStream && !displaySong && previewFetching;

  // openPage: true = 进入漫游并打开播放页（点整卡）；false = 直接播放，不离开首页（点播放键）
  const startFm = useCallback(
    async (openPage: boolean) => {
      if (pending) return;
      if (!isLoggedIn) {
        toast.error('请先登录');
        setLoginModalOpen(true);
        return;
      }
      /**
       * 已在漫游中（且流里还有歌）：按钮 = 只切播放态（暂停 / 继续），
       * 整卡 = 保证在播放 + 打开播放页。
       *
       * 「在漫游中但流已空」（把整批都点了不感兴趣）不归这里管：下面按「没有流」
       * 重新进入，才能自愈回到可播。
       */
      if (isFm && hasFmStream) {
        if (!openPage) {
          playerService.toggle();
          return;
        }
        if (!usePlayerStore.getState().playing) playerService.resume();
        openPlayerPage();
        return;
      }
      setPending(true);
      try {
        // 候选批次随进入一起交给播放器播种：卡片上展示的那首就是第一首播的
        // （已有漫游流时忽略 seed，只恢复位置）
        await setContentSource('personal_fm', previewSongs);
        /**
         * 这批候选已被「消费」成漫游流 → 标脏（**不重新请求**：查询此刻是禁用的，
         * invalidate 只打标记）。留这一手是为了「漫游流被清空」的回退：那时查询重新
         * 启用，会因为脏而取一批新的，而不是拿缓存里刚被点过「不感兴趣」的那几首。
         */
        void queryClient.invalidateQueries({
          queryKey: ['personal-fm', 'preview'],
        });
        if (openPage) openPlayerPage();
      } catch {
        toast.error('操作失败，请重试');
      } finally {
        setPending(false);
      }
    },
    [
      pending,
      isLoggedIn,
      isFm,
      hasFmStream,
      openPlayerPage,
      setLoginModalOpen,
      setContentSource,
      previewSongs,
      queryClient,
    ],
  );

  /**
   * 退出漫游：只把内容源切回用户队列（漫游流原样留着，下次进去接着听）。
   * 队列非空 → 接着放队列里那首；队列是空的 → 停播并复位（服务层语义，见 `setContentSource`）。
   * 不弹 toast：卡片的角标 / 按钮文案会自己变成「上次播放 / 继续私人漫游」，
   * 这本来就是一条很安静的退出。
   */
  const exitFm = useCallback(async () => {
    if (pending || exiting || !isFm) return;
    setExiting(true);
    try {
      await setContentSource('queue');
    } catch {
      toast.error('操作失败，请重试');
    } finally {
      setExiting(false);
    }
  }, [pending, exiting, isFm, setContentSource]);

  return {
    isFm,
    /** 漫游正在出声（不是「已暂停」）—— 卡片按钮图标 / 角标文案的唯一真相。 */
    playing,
    /** 已有漫游流：进入漫游会**恢复**上次的位置，而不是重新取歌。 */
    hasFmStream,
    preview,
    previewFetching,
    displaySong,
    showFmSkeleton,
    pending,
    /** 正在退出漫游（小圆钮转圈）。 */
    exiting,
    startFm,
    exitFm,
    isLoading,
  };
}
