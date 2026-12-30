/**
 * 播放页开合（flip）的共享契约。
 *
 * 应用板、播放面板与封面由 `hooks/usePlayerPanelTransition.ts` 的同一批 WAAPI
 * 动画驱动，共用这里的时长与互为时间镜像的两条曲线；不要再给某一块板子单独写 CSS
 * transition，否则启动帧、缓动或结束时机又会分叉。
 */

/** 开合时长（毫秒）。 */
export const PLAYER_FLIP_MS = 300;

/** 播放页正向进场曲线（所有参与转场的属性共用）。 */
export const PLAYER_FLIP_EASE: [number, number, number, number] = [
  0.22, 0.61, 0.36, 1,
];

/**
 * `PLAYER_FLIP_EASE` 的时间镜像。
 *
 * 若进场进度为 `f(t)`，严格倒放的退场进度必须是
 * `g(t) = 1 - f(1 - t)`。三次贝塞尔的时间反射等于把控制点的次序倒过来，
 * 再把每个坐标取 `1 - x`：得到 `[1 - x2, 1 - y2, 1 - x1, 1 - y1]`。
 * 退场从终点走向起点时使用这条曲线，任一时刻的画面才会与进场对应时刻完全重合；
 * 直接拿同一条曲线从终点跑回起点只是“反方向”，不是“倒放”。
 */
export const PLAYER_FLIP_REVERSE_EASE: [number, number, number, number] = [
  1 - PLAYER_FLIP_EASE[2],
  1 - PLAYER_FLIP_EASE[3],
  1 - PLAYER_FLIP_EASE[0],
  1 - PLAYER_FLIP_EASE[1],
];

/** 播放页封面请求尺寸：显示区约 448px（max-w-md），640 足够覆盖高 DPR */
export const PANEL_COVER_SIZE = 640;

/**
 * 播放栏那块封面瓦片上的标记：封面 FLIP 的起点/终点都按它实时量。
 * 它始终在文档里（面板稳定打开后应用只是 `visibility:hidden`，布局还在），所以随时可量。
 */
export const COVER_ANCHOR_ATTR = 'data-player-cover';
