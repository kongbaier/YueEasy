// PlayerContourProgress 私有轮廓算法的单元测试（纯逻辑，无 DOM 依赖）。

import { describe, expect, it } from 'vitest';
import {
  contourBandPath,
  contourCenterlinePath,
  contourLength,
  contourLengthAtX,
  contourRadius,
  contourRatioFromX,
  contourXFromRatio,
} from './bar-contour';

const W = 1000;
const H = 72;
const R = H / 2;

describe('contour', () => {
  it('半径按胶囊高度取 H/2，极窄时退化为 W/2', () => {
    expect(contourRadius(W, H)).toBe(R);
    expect(contourRadius(40, H)).toBe(20);
    expect(contourRadius(0, H)).toBe(0);
  });

  it('总长为 πR + (W - 2R)', () => {
    expect(contourLength(W, H)).toBeCloseTo(Math.PI * R + (W - 2 * R), 6);
    expect(contourLength(H, H)).toBeCloseTo(Math.PI * R, 6);
  });

  it('两端与中点映射正确（左赤道 0 / 顶中 50% / 右赤道 100%）', () => {
    expect(contourRatioFromX(W, H, 0)).toBeCloseTo(0, 10);
    expect(contourRatioFromX(W, H, W)).toBeCloseTo(1, 10);
    expect(contourRatioFromX(W, H, W / 2)).toBeCloseTo(0.5, 10);
    // 越界夹紧
    expect(contourRatioFromX(W, H, -50)).toBe(0);
    expect(contourRatioFromX(W, H, W + 50)).toBe(1);
  });

  it('弧 / 直段交界处连续', () => {
    const eps = 1e-6;
    expect(contourLengthAtX(W, H, R - eps)).toBeCloseTo(
      contourLengthAtX(W, H, R + eps),
      4,
    );
    expect(contourLengthAtX(W, H, W - R - eps)).toBeCloseTo(
      contourLengthAtX(W, H, W - R + eps),
      4,
    );
    // 左上弧顶点正好是 πR/2
    expect(contourLengthAtX(W, H, R)).toBeCloseTo((Math.PI * R) / 2, 6);
  });

  it('沿 x 单调递增', () => {
    let prev = -1;
    for (let i = 0; i <= 100; i += 1) {
      const ratio = contourRatioFromX(W, H, (W * i) / 100);
      expect(ratio).toBeGreaterThanOrEqual(prev);
      prev = ratio;
    }
  });

  it('x ↔ ratio 互为逆运算（裁切边界与指针位置一致）', () => {
    for (const x of [
      0,
      1,
      10,
      R,
      R + 50,
      W / 2,
      W - R - 50,
      W - R,
      W - 10,
      W,
    ]) {
      const ratio = contourRatioFromX(W, H, x);
      expect(contourXFromRatio(W, H, ratio)).toBeCloseTo(x, 6);
    }
    expect(contourXFromRatio(W, H, 0)).toBeCloseTo(0, 10);
    expect(contourXFromRatio(W, H, 0.5)).toBeCloseTo(W / 2, 6);
    expect(contourXFromRatio(W, H, 1)).toBeCloseTo(W, 10);
  });

  it('月牙带路径随厚度整体上移，两端收口', () => {
    const path = contourBandPath(W, H, 4);
    // 顶部直线整体上移 4px（y = -4），两端赤道仍接在原轮廓上
    expect(path).toContain('M 0 32');
    expect(path).toContain('A 36 36 0 0 1 36 -4');
    expect(path).toContain('L 964 -4');
    expect(path).toContain('A 36 36 0 0 0 964 0');
    expect(path).toContain('L 36 0');
    expect(path.trim().endsWith('Z')).toBe(true);
    // 厚度变化即整体上移量变化
    expect(contourBandPath(W, H, 6)).toContain('L 964 -6');
    expect(contourBandPath(W, H, 0)).toBe('');
  });

  it('热区中轴复用月牙厚度、胶囊宽度和圆角半径', () => {
    const path = contourCenterlinePath(W, H, 2);
    // 2px 月牙的中轴整体上移 1px；直线段和两侧仍使用整只胶囊的 W / R。
    expect(path).toBe(
      'M 0 35 A 36 36 0 0 1 36 -1 L 964 -1 A 36 36 0 0 1 1000 35',
    );
    expect(contourCenterlinePath(40, H, 2)).toBe(
      'M 0 35 A 20 20 0 0 1 20 -1 L 20 -1 A 20 20 0 0 1 40 35',
    );
    expect(contourCenterlinePath(0, H, 2)).toBe('');
  });

  it('极窄胶囊（W < H）也能给出合法路径与比例', () => {
    expect(contourBandPath(40, H, 4)).toContain('A 20 20');
    expect(contourRatioFromX(40, H, 20)).toBeCloseTo(0.5, 10);
    expect(contourRatioFromX(40, H, 40)).toBeCloseTo(1, 10);
    expect(contourXFromRatio(40, H, 0.5)).toBeCloseTo(20, 6);
  });

  it('空尺寸返回空路径与 0', () => {
    expect(contourBandPath(0, H, 4)).toBe('');
    expect(contourLength(0, H)).toBe(0);
    expect(contourRatioFromX(0, H, 0)).toBe(0);
  });
});
