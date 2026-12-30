import { useEffect } from 'react';
import type { RefObject } from 'react';
import { setDesktopLyricsHeight } from '@/tauri/desktopLyrics';

interface UseDesktopLyricsAutoHeightOptions {
  /** 整个自然高度下的布局根节点（功能栏 + 歌词区，含 padding / gap）。 */
  layoutRef: RefObject<HTMLElement | null>;
}

/**
 * 桌面歌词窗口的高度由这个窗口自己决定（ViewModel）。
 *
 * 透明窗口的高度就是「挡桌面的面积」：不能让内容躲在早已写死的大框里（多出来的空区
 * 既挡桌面点击，也会在大字号时把上下一句挤出可视区）。布局根节点没有 `h-screen` 约束，
 * 所以它的自然高度就是唯一答案，不再由组件层分别量功能栏和歌词块再相加。
 *
 * **宽度不在这里**：宽度由 `tauri.conf.json` 的 `width` / `maxWidth` 定死（歌词区域的上限也在那里），
 * Web 侧不按窗口宽度排版、也不反推窗口宽度 —— 高度只数行数，与宽度无关。
 *
 * 歌词区按当前设置预留最大高度，不会随某一句有没有译文而缩放；上报前再做一次去重。
 */
export function useDesktopLyricsAutoHeight({
  layoutRef,
}: UseDesktopLyricsAutoHeightOptions) {
  useEffect(() => {
    const layout = layoutRef.current;
    if (!layout) return;

    /** 上一次上报的高度：一样就不发 IPC（窗口也别动） */
    let reported = -1;

    const report = () => {
      const height = Math.ceil(layout.getBoundingClientRect().height);
      if (height <= 0 || height === reported) return;

      reported = height;
      void setDesktopLyricsHeight(height).catch(() => {
        // 发失败就允许下次重报（比如窗口刚销毁 / 还没就绪）
        reported = -1;
      });
    };

    const observer = new ResizeObserver(report);
    observer.observe(layout);
    report();

    return () => observer.disconnect();
  }, [layoutRef]);
}
