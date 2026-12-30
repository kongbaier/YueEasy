import { describe, expect, it } from 'vitest';
import type { DesktopLyricsPlayback } from '@/shared/types/desktopLyrics';
import {
  createPlaybackClock,
  playbackPositionAt,
  syncPlaybackClock,
} from './playback-clock';

function anchor(
  patch: Partial<DesktopLyricsPlayback> = {},
): DesktopLyricsPlayback {
  return {
    trackId: 1,
    positionMs: 1000,
    durationMs: 10_000,
    playing: true,
    hasTrack: true,
    sentAtMs: 1000,
    ...patch,
  };
}

describe('desktop playback clock', () => {
  it('首次锚点会补齐事件传递耗时', () => {
    const clock = syncPlaybackClock(
      createPlaybackClock(),
      anchor({ sentAtMs: 1000 }),
      250,
      1012,
    );

    expect(clock.positionMs).toBe(1012);
  });

  it('连续锚点的小偏差不会把平滑推进的本地时钟拉回', () => {
    const first = syncPlaybackClock(
      createPlaybackClock(),
      anchor({ positionMs: 1000, sentAtMs: 1000 }),
      100,
      1008,
    );

    // 本地已推进到 1258；新锚点因采样 / 传递抖动产生几毫秒偏差，不应造成可见回跳。
    const next = syncPlaybackClock(
      first,
      anchor({ positionMs: 1250, sentAtMs: 1100 }),
      350,
      1118,
    );

    expect(next.positionMs).toBe(playbackPositionAt(first, 350));
    expect(playbackPositionAt(next, 366)).toBe(1274);
  });

  it('暂停时立即落到锚点位置，不补事件耗时', () => {
    const playing = syncPlaybackClock(
      createPlaybackClock(),
      anchor(),
      100,
      1010,
    );
    const paused = syncPlaybackClock(
      playing,
      anchor({ positionMs: 1400, playing: false, sentAtMs: 1200 }),
      300,
      1030,
    );

    expect(paused.positionMs).toBe(1400);
    expect(playbackPositionAt(paused, 5000)).toBe(1400);
  });

  it('明显跳转与切歌都会立即重新定位', () => {
    const clock = syncPlaybackClock(
      createPlaybackClock(),
      anchor({ positionMs: 5000, sentAtMs: 1000 }),
      100,
      1005,
    );
    const sought = syncPlaybackClock(
      clock,
      anchor({ positionMs: 8000, sentAtMs: 1200 }),
      300,
      1205,
    );
    const nextTrack = syncPlaybackClock(
      sought,
      anchor({ trackId: 2, positionMs: 0, sentAtMs: 1250 }),
      350,
      1255,
    );

    expect(sought.positionMs).toBe(8005);
    expect(nextTrack.positionMs).toBe(5);
  });
});
