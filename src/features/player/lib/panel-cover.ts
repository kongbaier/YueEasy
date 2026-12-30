import { COVER_ANCHOR_ATTR, PANEL_COVER_SIZE } from '../constants';
import { decodeImage, getNcmImageUrl } from '@/shared/utils/image';

/**
 * 量播放栏那块 40px 封面瓦片 —— 封面 FLIP 的起点 / 终点。
 *
 * 用全局标记者是因为「谁在飞」和「从哪飞」分属两棵子树（面板在布局层、瓦片在播放栏），
 * 全站只有一块播放栏，属性标记就是最便宜的那根线。
 */
export const measureCoverAnchor = (): DOMRect | null =>
  document
    .querySelector<HTMLElement>(`[${COVER_ANCHOR_ATTR}]`)
    ?.getBoundingClientRect() ?? null;

/** 已预解码过的 URL（同一首歌反复悬停不重复 decode） */
const preloaded = new Set<string>();

/**
 * 预解码播放页那张 640 封面。
 *
 * 为什么不能等面板挂载再解：面板的封面与播放栏的缩略图是**两个 URL**（640 vs 50），
 * 必然各自请求 + 解码，而面板挂载的那一刻正好是封面开始 FLIP 的那一刻 —— 解码
 * （含光晕的首次光栅）会落在飞行动画里，表现为「飞到一半从骨架突然变成图」，
 * 运气差还会掉一帧。
 *
 * 所以用「指针进到播放栏封面」这个**意图信号**提前把图准备好：鼠标用户有 100ms+
 * 的提前量；键盘用户没有 hover，走原路径（正确性不受影响，只是可能看到上面那一跳）。
 */
export const preloadPanelCover = (picUrl: string | undefined): void => {
  if (!picUrl) return;
  const src = getNcmImageUrl(picUrl, PANEL_COVER_SIZE);
  if (!src || preloaded.has(src)) return;
  preloaded.add(src);
  void decodeImage(src);
};
