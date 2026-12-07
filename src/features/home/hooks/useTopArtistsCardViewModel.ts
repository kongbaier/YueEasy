import { useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getTopArtists } from '../home-service';

/**
 * 热门歌手卡片 viewmodel：取热门歌手榜，卡片只展示第一位。
 *
 * 公开接口，不做登录门禁；副标题用实体里现成的 `albumSize` / `musicSize`
 * （数据只有歌手详情接口才给，热门歌手榜同样带）。
 */
export function useTopArtistsCardViewModel() {
  const navigate = useNavigate();

  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['home:topArtists'],
    queryFn: () => getTopArtists(),
    // 歌手榜按周更新
    staleTime: 30 * 60 * 1000,
    retry: 1,
  });

  const artist = data?.[0] ?? null;

  const subtitle = useMemo(() => {
    if (!artist) return '';
    const { albumSize, musicSize } = artist;
    const parts = [
      albumSize ? `${albumSize} 张专辑` : null,
      musicSize ? `${musicSize} 首单曲` : null,
    ].filter(Boolean);
    return parts.join(' · ');
  }, [artist]);

  const goArtist = useCallback(() => {
    if (!artist) return;
    navigate(`/artist/${artist.id}`);
  }, [artist, navigate]);

  return {
    artist,
    subtitle,
    isPending,
    isError,
    refetch,
    goArtist,
  };
}
