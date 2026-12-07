import { useLayoutEffect, useRef } from 'react';
import { usePrefersReducedMotion } from '@/shared/hooks/usePrefersReducedMotion';

/** 扫描速度（px/s）：与卡片大小无关 —— 窗口拉宽后要走的路更长，时长随之变长，观感一样慢。
 *  实测一档：卡片宽 ≈473、高 ≈194 ⇒ 余量 279px ⇒ 单程 ≈18.6s。 */
const PAN_SPEED_PX_PER_S = 8;

/** 到两端时各停一下（ms）：让图片上缘 / 下缘真正看清，再折返。 */
const EDGE_HOLD_MS = 450;

const TOP = 'translate3d(0, 0, 0)';
const bottomOf = (overflow: number) => `translate3d(0, -${overflow}px, 0)`;
const centerOf = (overflow: number) => `translate3d(0, -${overflow / 2}px, 0)`;

const atTop = { transform: TOP };

/** 一趟（下 → 停 → 上 → 停）的总时长。 */
const cycleMs = (overflow: number) =>
  2 * ((overflow / PAN_SPEED_PX_PER_S) * 1000) + 2 * EDGE_HOLD_MS;

/**
 * 一个循环的关键帧：顶部 → 底部（停）→ 顶部（停）。
 * offset 由「时长」反推，所以两端的停顿就是 `EDGE_HOLD_MS`，不受速度影响；
 * 首尾关键帧相同（都在顶部），`iterations: Infinity` 因此无缝衔接。
 */
const framesFor = (overflow: number) => {
  const move = (overflow / PAN_SPEED_PX_PER_S) * 1000;
  const total = cycleMs(overflow);
  const bottom = { transform: bottomOf(overflow) };
  return [
    atTop,
    { ...bottom, offset: move / total },
    { ...bottom, offset: (move + EDGE_HOLD_MS) / total },
    { ...atTop, offset: (2 * move + EDGE_HOLD_MS) / total },
    atTop,
  ];
};

/**
 * 方形封面在长方形卡片里的纵向「扫描」（无休止地来回）。
 *
 * 卡片是长条、封面是正方形：`object-cover` 只能露出中间一条，整张图永远看不全。
 * 所以换个画法 —— 让封面按**卡片宽度**整幅铺开（正方形 ⇒ 高度 = 卡片宽 ≈ 卡片高的
 * 2.4 倍），再沿 Y 轴匀速平移：顶部（露出图片上缘）→ 底部（露出图片下缘）→ 再回扫，
 * 无限来回。`easing: 'linear'` 保证匀速（两端停顿是独立的「静止段」，不是缓动）。
 *
 * **起跑时机**：换歌时封面要先解码完、再交叉淡入淡出（`onSettled` 回调 = 淡出结束、
 * 新图独占画面），然后才从顶部开跑 —— 否则会先在旧图上扫、新图淡进来时已经在半路。
 * 所以 `src`（要显示的图）与 `settledSrc`（已淡入到位的图）分开传：
 * - `src` 一变 → 立刻停住并回到顶部（这就是「换歌回到从顶部开始状态」）；
 * - `settledSrc === src` → 从顶部起跑。
 *
 * 为什么用 WAAPI 而不是一条 CSS 类：
 * - 平移距离 = 图高 − 卡片高，随窗口宽度变化，得实测（时长也据此控制速度）；
 * - 换歌要能被“等就绪”打断并重排，加/删 class 做不到；改 `key` 又会连带重挂
 *   `CrossfadeImage`（丢掉交叉淡出的旧帧）。按上面两个输入重建 `animate()` 最直接。
 * - 切走再回来不重放：WAAPI 动画挂在元素上，不像 CSS 动画那样随 DOM 重插回到第 0 帧。
 *
 * 窗口缩放（卡片宽高都变）时**原地改关键帧与时长**，不从顶部重来 —— 否则拖窗口边会一直
 * 把封面甩回顶部。
 *
 * 返回 `clipRef`（固定为卡片高度的裁切窗口）与 `panRef`（整幅封面，被平移的那层）。
 */
export function useCoverPan(src?: string, settledSrc?: string) {
  const clipRef = useRef<HTMLDivElement>(null);
  const panRef = useRef<HTMLDivElement>(null);
  const reduceMotion = usePrefersReducedMotion();

  useLayoutEffect(() => {
    const clip = clipRef.current;
    const pan = panRef.current;
    if (!clip || !pan) return;

    /** 可平移的余量 = 图高（正方形 ⇒ = 卡片宽）− 卡片高；≤0 表示卡片比图还高。 */
    const measure = () => pan.offsetHeight - clip.clientHeight;

    // 每次重跑都先停住、钉回顶部：换歌 → 就停在这里等新图就绪；就绪 → 下面重新起跑
    pan.style.transform = TOP;

    let anim: Animation | null = null;
    let overflow = measure();

    if (reduceMotion) {
      // 减少动态效果：不扫，直接停在中间（等价于原来的 object-position: center）
      pan.style.transform = overflow > 0 ? centerOf(overflow) : TOP;
    } else if (overflow > 0 && src != null && settledSrc === src) {
      anim = pan.animate(framesFor(overflow), {
        duration: cycleMs(overflow),
        easing: 'linear',
        iterations: Infinity,
      });
    }

    // 卡片尺寸变了就重算（拖窗口时 ResizeObserver 会连发，所以改而不是重启动画）
    const observer = new ResizeObserver(() => {
      const next = measure();
      if (next === overflow) return;
      overflow = next;
      if (reduceMotion) {
        pan.style.transform = next > 0 ? centerOf(next) : TOP;
        return;
      }
      if (!anim) return; // 还在等新图就绪 / 没有余量：不用管，起跑时会重新量
      if (next <= 0) {
        anim.cancel();
        anim = null;
        return;
      }
      const effect = anim.effect as KeyframeEffect | null;
      effect?.updateTiming({ duration: cycleMs(next) });
      effect?.setKeyframes(framesFor(next));
    });
    observer.observe(clip);

    return () => {
      observer.disconnect();
      anim?.cancel();
      pan.style.transform = '';
    };
  }, [src, settledSrc, reduceMotion]);

  return { clipRef, panRef };
}
