import type { DesktopLyricsPlayback } from '@/shared/types/desktopLyrics';

/** 锚点与本地预测的偏差小于该值：视为采样 / 传递波动，不改本地时钟。 */
const REBASE_THRESHOLD_MS = 120;
/** 极端卡顿时不让旧锚点把进度无限向前补。 */
const MAX_EVENT_AGE_MS = 1000;

export interface DesktopPlaybackClock {
  trackId: number | null;
  positionMs: number;
  playing: boolean;
  /** 建立这个锚点的本地 `performance.now()`。 */
  updatedAt: number;
  initialized: boolean;
}

export function createPlaybackClock(): DesktopPlaybackClock {
  return {
    trackId: null,
    positionMs: 0,
    playing: false,
    updatedAt: 0,
    initialized: false,
  };
}

/** 当前本地时钟预测的播放位置；暂停时保持锚点位置不动。 */
export function playbackPositionAt(
  clock: DesktopPlaybackClock,
  now: number,
): number {
  if (!clock.playing) return clock.positionMs;
  return clock.positionMs + Math.max(0, now - clock.updatedAt);
}

/**
 * 用主窗口锚点校正本地时钟。
 *
 * 4Hz 锚点不直接成为下一帧的位置，否则每次到达都会把本地已平滑推进的进度回拨一个
 * “事件传递耗时”。这里先按发送时间补齐传递耗时，再与本地预测比较：
 * - 正常的小偏差完全忽略，让本地 rAF 继续匀速走；
 * - 切换曲目 / 播放态、暂停时定位或大幅跳转，才立即重新定位；
 * - 因而 IPC 只负责校准，60fps 的连续性始终由本窗口掌握。
 */
export function syncPlaybackClock(
  clock: DesktopPlaybackClock,
  anchor: DesktopLyricsPlayback,
  receivedAt: number,
  receivedEpochMs: number,
): DesktopPlaybackClock {
  const predicted = playbackPositionAt(clock, receivedAt);
  const rawAge = receivedEpochMs - anchor.sentAtMs;
  const age = anchor.playing
    ? Math.min(
        Math.max(Number.isFinite(rawAge) ? rawAge : 0, 0),
        MAX_EVENT_AGE_MS,
      )
    : 0;
  const target = anchor.positionMs + age;
  const transportChanged =
    !clock.initialized ||
    clock.trackId !== anchor.trackId ||
    clock.playing !== anchor.playing;
  const shouldRebase =
    transportChanged ||
    !anchor.playing ||
    Math.abs(target - predicted) > REBASE_THRESHOLD_MS;

  return {
    trackId: anchor.trackId,
    positionMs: shouldRebase ? target : predicted,
    playing: anchor.playing,
    updatedAt: receivedAt,
    initialized: true,
  };
}
