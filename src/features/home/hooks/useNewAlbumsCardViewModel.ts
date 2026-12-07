import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getNewAlbums } from '../home-service';

/**
 * 新碟上架卡片 viewmodel：取一批最新专辑，卡片只展示第一张（清单页留给以后）。
 *
 * 公开接口（未登录也返回内容），所以**不做 `enabled` 登录门禁**——
 * 首页右列因此不再是「登录后才像样」。失败 / 空数据由组件降级成渐变兜底卡。
 */
export function useNewAlbumsCardViewModel() {
  const navigate = useNavigate();

  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['home:newAlbums'],
    queryFn: () => getNewAlbums(),
    // 新碟按天更新，半小时内不重取
    staleTime: 30 * 60 * 1000,
    retry: 1,
  });

  const album = data?.[0] ?? null;

  const goAlbum = useCallback(() => {
    if (!album) return;
    navigate(`/album/${album.id}`);
  }, [album, navigate]);

  return {
    album,
    isPending,
    isError,
    refetch,
    goAlbum,
  };
}
