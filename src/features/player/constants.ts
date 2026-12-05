/**
 * 播放页开合（flip）的共享契约。
 *
 * 三组动画共用**同一档时长**，但它们分布在两个文件里：
 * - 板子 A（应用）的 CSS 过渡：`app/layout/index.tsx`
 * - 板子 B（播放页面板）的淡入淡出 + 封面 live FLIP：`hooks/usePlayerPanelTransition.ts`
 *
 * 时长必须只有一个来源：两边各写一个 300 时，「板子 A 先走完 / 后走完」这类错位
 * 只能靠肉眼发现，改一处也永远不知道另一处该不该跟着改。
 */

/** 开合时长（毫秒）。CSS 侧直接用毫秒，motion 侧除以 1000（它要秒）。 */
export const PLAYER_FLIP_MS = 300;

/** 封面飞行曲线（motion 的 cubic-bezier 元组） */
export const PLAYER_FLIP_EASE: [number, number, number, number] = [
  0.22, 0.61, 0.36, 1,
];

/** 播放页封面请求尺寸：显示区约 448px（max-w-md），640 足够覆盖高 DPR */
export const PANEL_COVER_SIZE = 640;

/**
 * 播放栏那块封面瓦片上的标记：封面 FLIP 的起点/终点都按它实时量。
 * 它始终在文档里（面板在场时只是 `invisible`，布局还在），所以随时可量。
 */
export const COVER_ANCHOR_ATTR = 'data-player-cover';
