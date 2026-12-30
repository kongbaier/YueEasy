import { describe, expect, it } from 'vitest';
import { PLAYER_FLIP_EASE, PLAYER_FLIP_REVERSE_EASE } from './constants';

describe('播放页转场曲线', () => {
  it('退场曲线是进场曲线的时间镜像', () => {
    const [x1, y1, x2, y2] = PLAYER_FLIP_EASE;

    expect(PLAYER_FLIP_REVERSE_EASE).toEqual([1 - x2, 1 - y2, 1 - x1, 1 - y1]);
    expect(PLAYER_FLIP_REVERSE_EASE).toEqual([0.64, 0, 0.78, 0.39]);
  });
});
