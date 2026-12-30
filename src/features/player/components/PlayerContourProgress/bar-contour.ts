/**
 * PlayerContourProgress 私有的胶囊上沿轮廓几何（纯函数，可单测）。
 *
 * 胶囊高 H、宽 W，`rounded-full` 下圆角半径 `R = min(H/2, W/2)`。
 * 上半外轮廓从左侧赤道出发，沿上半外轮廓顺时针到右侧赤道：
 *
 *   (0, H/2) ─左上弧→ (R, 0) ─顶部直线→ (W-R, 0) ─右上弧→ (W, H/2)
 *
 * 横坐标 x 沿整条路径单调递增，所以「指针 x → 弧长比例」有唯一解；进度填充与
 * 悬停 / 拖拽 seek 都走同一套换算，保证光标位置与填充端点严格对齐。
 *
 * 进度条的可见形状是「月牙带」：把上半轮廓整体上移 `thickness` 后，露在原轮廓上方的
 * 那条带（顶部厚 thickness，两侧圆角处法向厚度收窄到 0，两端收尖）；hover 不改显示宽度。
 */

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const round2 = (value: number): number => Number(value.toFixed(2));

/** 圆角半径：正常胶囊为 H/2；极窄（W < H）时退化为 W/2，保证路径仍是合法圆弧。 */
export function contourRadius(width: number, height: number): number {
  return Math.max(0, Math.min(height / 2, width / 2));
}

/** 上半外轮廓总长：两段 1/4 圆弧（合计 πR）+ 顶部直线（W - 2R）。 */
export function contourLength(width: number, height: number): number {
  if (width <= 0 || height <= 0) return 0;
  const r = contourRadius(width, height);
  return Math.PI * r + Math.max(0, width - 2 * r);
}

/** 轮廓上横坐标 x 处已经走过的弧长。 */
export function contourLengthAtX(
  width: number,
  height: number,
  x: number,
): number {
  if (width <= 0 || height <= 0) return 0;
  const r = contourRadius(width, height);
  if (r <= 0) return clamp(x, 0, width);
  const cx = clamp(x, 0, width);

  // 左上弧：圆心 (R, H/2)，从左侧赤道到顶点；x = R(1 - cosφ)
  if (cx <= r) {
    const phi = Math.acos(clamp(1 - cx / r, -1, 1));
    return r * phi;
  }
  // 顶部直线
  if (cx <= width - r) {
    return (Math.PI * r) / 2 + (cx - r);
  }
  // 右上弧：圆心 (W-R, H/2)，从顶点到右侧赤道；x = W - R + R·sinφ
  const t = clamp((cx - (width - r)) / r, 0, 1);
  return (Math.PI * r) / 2 + Math.max(0, width - 2 * r) + r * Math.asin(t);
}

/** 横坐标 x → 上半轮廓弧长比例 [0,1]（指针 / 悬停 / 拖拽统一入口）。 */
export function contourRatioFromX(
  width: number,
  height: number,
  x: number,
): number {
  const total = contourLength(width, height);
  if (total <= 0) return 0;
  return clamp(contourLengthAtX(width, height, x) / total, 0, 1);
}

/** 弧长比例 [0,1] → 横坐标 x（`contourRatioFromX` 的逆；进度填充的裁切边界）。 */
export function contourXFromRatio(
  width: number,
  height: number,
  ratio: number,
): number {
  if (width <= 0 || height <= 0) return 0;
  const total = contourLength(width, height);
  if (total <= 0) return 0;
  const length = clamp(ratio, 0, 1) * total;
  const r = contourRadius(width, height);
  if (r <= 0) return clamp(length, 0, width);

  const arc = (Math.PI * r) / 2;
  const straight = Math.max(0, width - 2 * r);
  if (length <= arc) {
    const phi = length / r;
    return r * (1 - Math.cos(phi));
  }
  if (length <= arc + straight) {
    return r + (length - arc);
  }
  const phi = clamp((length - arc - straight) / r, 0, Math.PI / 2);
  return width - r + r * Math.sin(phi);
}

/**
 * 可见月牙带的中轴线。交互热区以透明、恒定宽度的描边沿它绘制，所以厚度沿弧线保持
 * 一致；圆角半径仍由 `contourRadius(width, height)` 统一计算，不能另写一套圆角。
 */
export function contourCenterlinePath(
  width: number,
  height: number,
  bandThickness: number,
): string {
  if (width <= 0 || height <= 0 || bandThickness <= 0) return '';
  const r = contourRadius(width, height);
  const rr = round2(r);
  const shift = round2(bandThickness / 2);
  const y = round2(height / 2 - shift);
  const top = round2(-shift);
  return [
    `M 0 ${y}`,
    `A ${rr} ${rr} 0 0 1 ${rr} ${top}`,
    `L ${round2(width - r)} ${top}`,
    `A ${rr} ${rr} 0 0 1 ${round2(width)} ${y}`,
  ].join(' ');
}

/**
 * 「错位月牙带」的闭合路径：胶囊上半轮廓整体上移 `thickness` 后的轮廓（上边界）+ 原上半轮廓
 * （下边界，反向走）+ 两端收口，围成进度条的可见形状。
 *
 * 坐标系同外框：x∈[0,W]、y∈[0,H]，上移部分落在负 y（调用方需允许 SVG 溢出）。
 */
export function contourBandPath(
  width: number,
  height: number,
  thickness: number,
): string {
  if (width <= 0 || height <= 0 || thickness <= 0) return '';
  const r = contourRadius(width, height);
  const rr = round2(r);
  const cy = round2(height / 2);
  const top = round2(-thickness);
  return [
    // 上边界：上移后的上半轮廓（左赤道 → 左上弧 → 顶直线 → 右上弧 → 右赤道）
    `M 0 ${round2(height / 2 - thickness)}`,
    `A ${rr} ${rr} 0 0 1 ${rr} ${top}`,
    `L ${round2(width - r)} ${top}`,
    `A ${rr} ${rr} 0 0 1 ${round2(width)} ${round2(height / 2 - thickness)}`,
    // 右端竖线 → 下边界：原上半轮廓反向走回左赤道
    `L ${round2(width)} ${cy}`,
    `A ${rr} ${rr} 0 0 0 ${round2(width - r)} 0`,
    `L ${rr} 0`,
    `A ${rr} ${rr} 0 0 0 0 ${cy}`,
    'Z',
  ].join(' ');
}
