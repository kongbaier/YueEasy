import { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULTS_PLAYER } from '@/shared/constants/player';
import type {
  DesktopLyricsPlayback,
  DesktopLyricsSnapshot,
} from '@/shared/types/desktopLyrics';
import type { DesktopLyricsSettings } from '@/shared/types/settings';
import {
  emitDesktopLyricsRequest,
  onDesktopLyricsPlayback,
  onDesktopLyricsReveal,
  onDesktopLyricsSnapshot,
  onDesktopLyricsState,
} from '@/tauri/desktopLyrics';
import { computeActiveLine } from '../core/active-line';
import {
  createPlaybackClock,
  playbackPositionAt,
  syncPlaybackClock,
} from '../core/playback-clock';
import { computeScrollTargetLine } from '../core/scroll-target';

const EMPTY_SNAPSHOT: DesktopLyricsSnapshot = {
  trackId: null,
  title: '',
  artist: '',
  lines: [],
  translations: [],
};

/**
 * 桌面歌词窗口的 ViewModel。
 *
 * 播放进度只收 4Hz 的锚点，插值到 60fps 在本地做（rAF）：逐字歌词的填充需要每帧刷新，
 * 而每帧走一次 IPC 会把主窗口的渲染也拖下水。
 *
 * 本窗口不持可写状态：锁定 / 排版都以主窗口推来的 `settings` 为准（settings 唯一真相在主窗口）。
 */
export function useDesktopLyricsView() {
  const [snapshot, setSnapshot] = useState(EMPTY_SNAPSHOT);
  const [settings, setSettings] = useState<DesktopLyricsSettings>(
    DEFAULTS_PLAYER.desktopLyrics,
  );
  /** 锁定态下 Rust 观测到的「悬停够久」揭示态（此时窗口才可点）。 */
  const [revealed, setRevealed] = useState(false);
  const [transport, setTransport] = useState({
    playing: false,
    hasTrack: false,
  });
  const [positionMs, setPositionMs] = useState(0);
  const clockRef = useRef(createPlaybackClock());

  useEffect(() => {
    let disposed = false;
    const unlisteners: Array<() => void> = [];

    const applyPlayback = (payload: DesktopLyricsPlayback) => {
      const receivedAt = performance.now();
      const clock = syncPlaybackClock(
        clockRef.current,
        payload,
        receivedAt,
        Date.now(),
      );
      clockRef.current = clock;

      // 写入的是校正后的本地预测值，不是迟到的 payload：4Hz 到达也不会造成回跳。
      setPositionMs(playbackPositionAt(clock, receivedAt));
      setTransport((current) =>
        current.playing === payload.playing &&
        current.hasTrack === payload.hasTrack
          ? current
          : { playing: payload.playing, hasTrack: payload.hasTrack },
      );
    };

    const bind = async () => {
      const bound = await Promise.all([
        onDesktopLyricsSnapshot(setSnapshot),
        onDesktopLyricsPlayback(applyPlayback),
        onDesktopLyricsState((payload) => {
          setSettings(payload.settings);
        }),
        onDesktopLyricsReveal((payload) => setRevealed(payload.revealed)),
      ]);
      if (disposed) {
        bound.forEach((unlisten) => unlisten());
        return;
      }
      unlisteners.push(...bound);
      // 窗口可能在主窗口推送之后才挂载（首次开启 / 重开）：主动要一次全量
      void emitDesktopLyricsRequest({ action: 'sync' });
    };

    void bind();

    return () => {
      disposed = true;
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, []);

  // 播放中才需要每帧插值；暂停时进度是静止的，rAF 直接停掉
  useEffect(() => {
    if (!transport.playing) return;

    let rafId = 0;
    const tick = () => {
      setPositionMs(playbackPositionAt(clockRef.current, performance.now()));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(rafId);
  }, [transport.playing]);

  const lines = snapshot.lines;
  const translations = snapshot.translations;

  // 整首有没有翻译：`translations` 与 `lines` 按下标对齐，没翻译时是等长的空串数组，
  // 所以「数组非空」不代表有翻译。翻译行只在真的有翻译时才占位
  // （否则默认永远挂一行空占位，看着像凭空多出一行）。
  const hasTranslation = useMemo(
    () => translations.some((text) => text.trim().length > 0),
    [translations],
  );

  const activeLine = useMemo(
    () => computeActiveLine(positionMs / 1000, lines),
    [positionMs, lines],
  );

  // 空行（间奏）不显示：沿用歌词页的「播放行 → 展示行」换算
  const displayLine = useMemo(
    () => computeScrollTargetLine(activeLine, lines),
    [activeLine, lines],
  );

  return {
    lines,
    translations,
    hasTranslation,
    displayLine,
    positionMs,
    playing: transport.playing,
    hasTrack: transport.hasTrack,
    settings,
    locked: settings.locked,
    revealed,
    hasLyrics: lines.length > 0,
  };
}
