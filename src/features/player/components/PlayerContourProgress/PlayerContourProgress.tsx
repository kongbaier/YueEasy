import { useEffect, useId, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { FollowTooltip } from '@/features/player/components/FollowTooltip';
import { useDragScrub } from '@/features/player/hooks/useDragScrub';
import { usePlayer } from '@/features/player/hooks/usePlayer';
import { useProgress } from '@/features/player/hooks/useProgress';
import {
  contourBandPath,
  contourCenterlinePath,
  contourRatioFromX,
  contourXFromRatio,
} from './bar-contour';
import { formatDuration } from '@/shared/utils/format';

/** 拖拽热区沿可见月牙中轴铺开的法向宽度，左右裁到胶囊宽度内。 */
const HIT_STROKE_WIDTH = 12;

/** 观察胶囊外框尺寸（路径几何依赖动态宽度；侧栏折叠 / 窗口缩放时实时更新）。 */
function usePillSize(ref: RefObject<HTMLDivElement | null>) {
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize((prev) =>
        prev.width === width && prev.height === height
          ? prev
          : { width, height },
      );
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  return size;
}

/**
 * 浮层胶囊的进度条：沿胶囊上沿的「错位月牙带」显示进度。
 *
 * 形状 = 把胶囊上半轮廓整体上移厚度 `thickness` 后，露在原轮廓上方的那条带：
 * 顶部厚 `thickness`，两侧圆角处法向厚度平滑收窄到 0，两端收尖（0→thickness→0），
 * 相当于「前面的胶囊挡住后面的、只露出后面上移后多出来的一圈」。hover 不改变显示宽度。
 *
 * - 测量层 `-inset-px` 覆盖到 border-box（= 胶囊外边线），路径坐标与指针 x 都按它换算；
 * - 进度 = 用竖向裁切把月牙带裁到 `x ≤ contourXFromRatio(比例)`：指针 x 经
 *   `contourRatioFromX` 换算成弧长比例、再逆变换回 x，因此填充边界始终落在光标 / 播放进度
 *   对应的横坐标上；
 * - 交互热区是沿月牙中轴绘制的等宽透明描边，左右裁到胶囊宽度；不能退化成顶部矩形带；
 * - 时间气泡仍用 `FollowTooltip` 锚定整条胶囊，x 取光标相对外框的横坐标。
 */
export const PlayerContourProgress = () => {
  const { percentage, formatted } = useProgress();
  const { seek, duration } = usePlayer();

  const pillRef = useRef<HTMLDivElement>(null);
  const hitRef = useRef<SVGPathElement>(null);
  const { width, height } = usePillSize(pillRef);

  const [scrubPercentage, setScrubPercentage] = useState<number | null>(null);
  const [hoverPercentage, setHoverPercentage] = useState<number | null>(null);
  const [hoverBarX, setHoverBarX] = useState(0);

  const clipId = `${useId().replace(/[^a-zA-Z0-9_-]/g, '')}-mask`;
  const hitClipId = `${useId().replace(/[^a-zA-Z0-9_-]/g, '')}-hit`;

  const displayPercentage = scrubPercentage ?? percentage;
  const ratio = Math.min(1, Math.max(0, displayPercentage / 100));

  const ratioAtClientX = (clientX: number): number => {
    const pill = pillRef.current;
    if (!pill) return 0;
    const rect = pill.getBoundingClientRect();
    return contourRatioFromX(rect.width, rect.height, clientX - rect.left);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const pill = pillRef.current;
    if (!pill) return;
    const rect = pill.getBoundingClientRect();
    setHoverBarX(e.clientX - rect.left);
    setHoverPercentage(ratioAtClientX(e.clientX) * 100);
  };

  const handlePointerLeave = () => {
    setHoverPercentage(null);
  };

  const handlePointerDown = useDragScrub(hitRef, {
    ratioFromX: (clientX) => ratioAtClientX(clientX),
    onScrub: (r) => setScrubPercentage(r * 100),
    onCommit: (r) => {
      seek(r * duration);
      setScrubPercentage(null);
    },
  });

  const ready = width > 0 && height > 0;
  // 月牙带厚度（上移量）：比原来收窄一点；hover 只影响热区交互与气泡，不再改显示宽度
  const thickness = 2;
  const bandPath = ready ? contourBandPath(width, height, thickness) : '';
  const hitPath = ready ? contourCenterlinePath(width, height, thickness) : '';
  // 填充右边界：与指针 x / 弧长比例严格对应（见文件头注释）
  const cutX = ready ? contourXFromRatio(width, height, ratio) : 0;
  const hoverTime =
    hoverPercentage !== null && duration > 0
      ? (hoverPercentage / 100) * duration
      : 0;

  return (
    <div className="pointer-events-none absolute -inset-px" ref={pillRef}>
      {ready && (
        <svg
          aria-hidden
          className="absolute inset-0 size-full overflow-visible"
          viewBox={`0 0 ${width} ${height}`}
        >
          <defs>
            <clipPath id={clipId}>
              {/* 裁切左界留 2px 溢出余量；右界 = 进度对应横坐标 */}
              <rect height={height * 2} width={cutX + 2} x={-2} y={-height} />
            </clipPath>
            <clipPath id={hitClipId}>
              {/* 描边会天然向左右各外扩半个宽度；裁到 0..W，热区横宽与胶囊一致 */}
              <rect
                height={height + HIT_STROKE_WIDTH * 2}
                width={width}
                x={0}
                y={-HIT_STROKE_WIDTH}
              />
            </clipPath>
          </defs>
          {/* 进度：月牙带按进度裁切（不显示轨道） */}
          <path
            className="fill-primary"
            clipPath={`url(#${clipId})`}
            d={bandPath}
            // 0% 时隐藏，避免裁切边缘残留
            style={{ opacity: ratio > 0 ? 1 : 0 }}
          />
          {/* 透明命中层：等宽描边沿同一中轴和圆弧走，不绘制任何视觉内容 */}
          <path
            className="cursor-pointer"
            clipPath={`url(#${hitClipId})`}
            d={hitPath}
            fill="none"
            onPointerDown={handlePointerDown}
            onPointerLeave={handlePointerLeave}
            onPointerMove={handlePointerMove}
            pointerEvents="stroke"
            ref={hitRef}
            stroke="transparent"
            strokeLinecap="butt"
            strokeWidth={HIT_STROKE_WIDTH}
          />
        </svg>
      )}

      <FollowTooltip
        anchorRef={pillRef}
        open={hoverPercentage !== null}
        x={hoverBarX}
      >
        <span className="inline-block min-w-[11ch] text-center">
          <span className="text-primary">{formatDuration(hoverTime)}</span>/
          {formatted.duration}
        </span>
      </FollowTooltip>
    </div>
  );
};
