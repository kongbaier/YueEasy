import { LikeButton } from '@/features/like/components/LikeButton';
import { LyricsToggle } from '@/features/lyrics/components/LyricsToggle';
import { Button } from '@/shared/ui/button';
import { cn } from 'cn';
import {
  Download,
  Ellipsis,
  ListMusic,
  MessageCircleMore,
  Share2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { usePlayer } from '../hooks/usePlayer';
import { FmTrashButton } from './FmTrashButton';
import type { TabKeys } from '../PlayerPanel';

export const PlayerMenu = ({
  tabKey,
  changeShowTab,
}: {
  tabKey: TabKeys;
  changeShowTab: (tab: TabKeys) => void;
}) => {
  const { currentTrack, isFm } = usePlayer();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [moreOpen]);

  const showComments = tabKey === 'comments';
  const showQueue = !isFm && tabKey === 'queue';

  const handleToggle = (tab: TabKeys) => {
    if (isFm && tab === 'queue') return; // 漫游没有播放列表
    if (tab === tabKey) {
      changeShowTab('lyrics');
    } else {
      changeShowTab(tab);
    }
  };

  return (
    <div className="w-full shrink-0 h-1/10 flex justify-between items-center gap-1 text-foreground">
      <LikeButton track={currentTrack} size="icon-lg" />
      <Button
        className={cn(
          showComments
            ? 'text-primary hover:text-primary'
            : 'text-foreground hover:bg-transparent hover:text-primary',
        )}
        onClick={() => handleToggle('comments')}
        size="icon-lg"
        variant={showComments ? 'secondary' : 'ghost'}
      >
        <MessageCircleMore className="size-5" strokeWidth={1.5} />
      </Button>
      {/* 漫游下队列是流式推荐（不存在「播放列表」）→ 队列按钮换成「不感兴趣」 */}
      {isFm ? (
        <FmTrashButton
          iconClassName="size-5"
          size="icon-lg"
          strokeWidth={1.5}
        />
      ) : (
        <Button
          className={cn(
            showQueue
              ? 'text-primary hover:text-primary'
              : 'text-foreground hover:bg-transparent hover:text-primary',
          )}
          onClick={() => handleToggle('queue')}
          size="icon-lg"
          variant={showQueue ? 'secondary' : 'ghost'}
        >
          <ListMusic className="size-5" strokeWidth={1.5} />
        </Button>
      )}
      <LyricsToggle
        iconClassName="size-5"
        inactiveClassName="text-foreground hover:bg-transparent hover:text-primary"
        size="icon-lg"
        strokeWidth={1.5}
      />
      <div className="relative" ref={moreRef}>
        <Button
          onClick={() => setMoreOpen((v) => !v)}
          size="icon-lg"
          variant={moreOpen ? 'secondary' : 'ghost'}
        >
          <Ellipsis className="size-5" strokeWidth={1.5} />
        </Button>
        {moreOpen && (
          <div className="absolute bottom-full right-0 mb-1 bg-popover border border-border rounded-lg shadow-lg py-1 min-w-30 z-50">
            <Button
              className="w-full justify-start opacity-60"
              disabled
              size="sm"
              variant="ghost"
            >
              <Share2 className="size-4" />
              分享
            </Button>
            <Button
              className="w-full justify-start opacity-60"
              size="sm"
              variant="ghost"
            >
              <Download className="size-4" />
              下载
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};
