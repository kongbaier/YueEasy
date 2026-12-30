import { Lock, MicVocal, Unlock } from 'lucide-react';
import { Button } from '@/shared/ui/button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/shared/ui/context-menu';
import { cn } from '@/shared/utils/cn';
import { useDesktopLyrics } from '../hooks/useDesktopLyrics';

/**
 * 桌面歌词开关（PlayerBar / 播放页共用）。
 *
 * 左键：开 / 关；右键：锁定（鼠标穿透）与解锁 ——
 * 锁定后桌面歌词窗口整体点不到，所以解锁入口必须留在这里。
 */
export const LyricsToggle = ({
  iconClassName = 'size-4.5',
  inactiveClassName = 'hover:text-primary',
  size = 'icon',
  strokeWidth,
}: {
  iconClassName?: string;
  /** 关闭态的按钮样式；启用态统一使用主色 + secondary，保持各入口状态一致。 */
  inactiveClassName?: string;
  size?: 'icon' | 'icon-sm' | 'icon-lg';
  strokeWidth?: number;
}) => {
  const { enabled, locked, toggle, setLocked } = useDesktopLyrics();
  const label = enabled ? '关闭桌面歌词' : '开启桌面歌词';

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={
          <Button
            aria-label={label}
            className={cn(enabled ? 'text-primary' : inactiveClassName)}
            onClick={toggle}
            size={size}
            title={label}
            variant={enabled ? 'secondary' : 'ghost'}
          >
            <MicVocal className={iconClassName} strokeWidth={strokeWidth} />
          </Button>
        }
      />
      <ContextMenuContent>
        <ContextMenuItem disabled={!enabled} onClick={() => setLocked(!locked)}>
          {locked ? <Unlock /> : <Lock />}
          {locked ? '解锁桌面歌词' : '锁定桌面歌词'}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onClick={toggle}>
          {enabled ? '关闭桌面歌词' : '开启桌面歌词'}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
};
