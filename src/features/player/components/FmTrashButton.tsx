import { Loader2, ThumbsDown } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/shared/ui/button';
import { toast } from '@/shared/lib/toast';
import { cn } from '@/shared/utils/cn';
import { usePlayer } from '@/features/player/hooks/usePlayer';

/**
 * 私人漫游的「不感兴趣」按钮（播放栏与播放页共用）。
 *
 * 漫游下没有「播放列表」这个概念（队列是流式推荐，不是用户自己排的列表），
 * 所以播放栏 / 播放页里那块队列按钮在漫游态被它替换。点下去上报服务端
 * （推荐流据此调整），当前曲滑出、下一首接上。
 *
 * 两个使用点的尺寸差异靠 props 传，交互（pending / toast）只在这里写一遍。
 */
export const FmTrashButton = ({
  className,
  iconClassName = 'size-4.5',
  size = 'icon',
  strokeWidth,
}: {
  className?: string;
  iconClassName?: string;
  size?: 'icon' | 'icon-sm' | 'icon-lg';
  strokeWidth?: number;
}) => {
  const { fmTrash } = usePlayer();
  const [pending, setPending] = useState(false);

  const handleTrash = async () => {
    if (pending) return;
    setPending(true);
    try {
      await fmTrash();
      toast.success('已减少此类推荐');
    } catch {
      toast.error('操作失败，请重试');
    } finally {
      setPending(false);
    }
  };

  return (
    <Button
      aria-label="不感兴趣"
      className={cn(
        'text-foreground hover:bg-transparent hover:text-primary',
        className,
      )}
      disabled={pending}
      onClick={handleTrash}
      size={size}
      title="不感兴趣"
      type="button"
      variant="ghost"
    >
      {pending ? (
        <Loader2 className={cn(iconClassName, 'animate-spin')} />
      ) : (
        <ThumbsDown className={iconClassName} strokeWidth={strokeWidth} />
      )}
    </Button>
  );
};
