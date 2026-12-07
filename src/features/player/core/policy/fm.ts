// FmPolicy —— 推荐流（IPlaybackPolicy 实现）。
//
// 组合 TrackQueue（流式队列），固定 sequential（无 shuffle）；Repeat 仅 off / one。
// 语义：流式续歌 —— 手动 next 与自然结束都在已取曲内推进；耗尽（isExhausted）由外部
// 适配层 fetch 后 append 续歌。曲目身份经 currentId 暴露给服务端「不感兴趣」上报。
//
// Repeat 是**自动播放**的终止策略，与手动导航无关：`next()`（手动点下一首 / 跳过不可播）
// 永远推进到队列里的下一首，即使 repeat = one；只有 `handleAutoNext()`（自然结束）
// 才因 one 停在当前曲。否则「单曲循环」会把漫游焊死在一首歌上，用户点什么都不动。

import type { PlayerCoreTrack } from '@/shared/lib/player-core/models/track';
import type { IPlaybackPolicy, Repeat } from '../types';
import { TrackQueue } from '../TrackQueue';

export class FmPolicy implements IPlaybackPolicy {
  private readonly queue = new TrackQueue();
  private repeat: Repeat = 'off';
  private exhausted = false;

  getCurrent(): PlayerCoreTrack | null {
    return this.queue.current();
  }

  next(): PlayerCoreTrack | null {
    const cur = this.queue.currentIdx();
    if (cur == null) {
      this.exhausted = true;
      return null;
    }
    const n = cur + 1;
    if (n >= this.queue.length) {
      this.exhausted = true;
      return null;
    }
    this.exhausted = false;
    this.queue.goTo(n);
    return this.queue.current();
  }

  previous(): PlayerCoreTrack | null {
    const cur = this.queue.currentIdx();
    this.exhausted = false;
    if (cur == null || cur === 0) return this.queue.current();
    this.queue.goTo(cur - 1);
    return this.queue.current();
  }

  append(tracks: PlayerCoreTrack[]): void {
    this.queue.append(tracks);
    this.exhausted = false;
  }

  remove(id: string): void {
    this.queue.removeById(id);
  }

  clear(): void {
    this.exhausted = false;
    this.queue.clear();
  }

  handleAutoNext(): PlayerCoreTrack | null {
    // 只有自然结束尊重 repeat：one 原地重播（编排层据此走 replayCurrent，不重新取数）
    if (this.repeat === 'one') return this.queue.current();
    return this.next();
  }

  get isExhausted(): boolean {
    return this.exhausted;
  }

  get tracks(): readonly PlayerCoreTrack[] {
    return this.queue.items();
  }

  initialize(): void {
    this.exhausted = false;
  }

  dispose(): void {
    this.queue.clear();
  }

  // ── 具体方法 ──

  /** 当前曲（= getCurrent 别名）。 */
  current(): PlayerCoreTrack | null {
    return this.queue.current();
  }

  /** 当前索引；空队列 null。 */
  currentIndex(): number | null {
    return this.queue.currentIdx();
  }

  /** 进入推荐流：以初始曲目重置队列。 */
  seed(track: PlayerCoreTrack): void {
    this.exhausted = false;
    this.queue.replace([track], 0);
  }

  /** 从快照恢复（整批替换 + 定位）。 */
  seedFrom(tracks: PlayerCoreTrack[], index = 0): void {
    this.exhausted = false;
    this.queue.replace(tracks, index);
  }

  /** 从开头重新播放（耗尽后点播放）。空队列 null。 */
  restart(): PlayerCoreTrack | null {
    this.exhausted = false;
    if (this.queue.length === 0) {
      this.queue.goTo(null);
      return null;
    }
    this.queue.goTo(0);
    return this.queue.current();
  }

  setRepeat(repeat: Repeat): void {
    // FM 无「整队循环」，all 归一为 off
    this.repeat = repeat === 'all' ? 'off' : repeat;
  }

  /**
   * 只读预测下一首（不改索引、不改 exhausted）——供 URL 预取用。
   * FM 是流式的：批次未 append 时没有「已知的下一首」，返回 null（此时不预取）。
   */
  peekNext(): PlayerCoreTrack | null {
    if (this.repeat === 'one') return this.queue.current();
    const cur = this.queue.currentIdx();
    if (cur == null) return null;
    return this.queue.items()[cur + 1] ?? null;
  }

  repeatValue(): Repeat {
    return this.repeat;
  }

  /** 「不感兴趣」：移除当前曲，下一首滑入。 */
  removeCurrent(): PlayerCoreTrack | null {
    const i = this.queue.currentIdx();
    return i == null ? null : this.queue.removeAt(i);
  }

  /** 当前曲 id（供服务端去重 / 不感兴趣上报）。 */
  currentId(): string | null {
    return this.queue.current()?.id ?? null;
  }
}
