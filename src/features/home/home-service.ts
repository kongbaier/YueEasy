import { BannerType } from '@/shared/types/uiModels';
import { ncm } from '@/tauri';

export const getBanners = async () => {
  const r = await ncm.banner();
  return r.filter((banner) => banner.targetType !== BannerType.AD);
};

export const getPersonalized = (limit = 20) => {
  return ncm.personalized(limit);
};

export const getPersonalFmPreview = () => {
  return ncm.personalFm();
};

export const getTopPlaylists = async (cat = '全部', limit = 20) => {
  const res = await ncm.topPlaylist(cat, limit);
  return res.playlists;
};

/** 新碟上架（公开接口）：取一张最新的就够了，清单留给以后的新碟页。 */
export const getNewAlbums = (limit = 10) => {
  return ncm.albumNew(limit);
};

/** 热门歌手（公开接口）。 */
export const getTopArtists = (limit = 10) => {
  return ncm.topArtists(limit);
};
