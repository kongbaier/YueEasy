import { Lyrics } from '@/features/lyrics/components/Lyrics';
import { PlayerTabPanel } from './PlayerTabPanel';

/**
 * 播放页歌词页签：只套右侧统一面板壳。
 * 歌词的位移、自动跟随与滚轮边界由 Lyrics 自己的 transform 引擎负责，这里不能再创建
 * ScrollArea —— 否则会出现浏览器 scrollTop 与 translateY 两套滚动真相。
 */
export const PlayerPageLyrics = () => (
  <PlayerTabPanel title="歌词">
    <Lyrics />
  </PlayerTabPanel>
);
