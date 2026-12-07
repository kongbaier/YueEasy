//! 歌曲域：专辑 / 播放地址 / 歌曲详情 / 歌词 / 点赞 / 最近播放。

use ncm_api_rs::Query;

use super::{call, NcmService};
use crate::model::entity::{
    Album, AlbumDetail, LikeList, Lyric, PlayUrl, RecentSongs, Song, SongUrlResult,
};
use crate::model::error::Result;
use crate::model::{mapper, response};
use crate::netease::client::{self, QueryExt};
use crate::netease::NcmState;

/// 歌词来源：`/lyric`（旧）与 `/lyric/new`（新，带逐字 yrc）响应同形。
#[derive(Clone, Copy)]
enum LyricSource {
    Legacy,
    New,
}

impl NcmService {
    pub async fn album(state: &NcmState, id: i64) -> Result<AlbumDetail> {
        let dto: response::AlbumDetailResponseDto =
            call!(state, Query::new().p("id", id), album).await?;
        Ok(mapper::map_album_detail(dto))
    }

    /// 新碟上架（`/api/album/new`，公开接口，不要求登录）。
    ///
    /// `area` = `ALL` / `ZH` / `EA` / `KR` / `JP`；crate 缺省 `ALL` + `limit=30`。
    pub async fn album_new(
        state: &NcmState,
        limit: Option<i64>,
        offset: Option<i64>,
        area: Option<String>,
    ) -> Result<Vec<Album>> {
        let dto: response::NewAlbumsResponseDto = call!(
            state,
            Query::new()
                .o("limit", limit)
                .o("offset", offset)
                .o("area", area),
            album_new
        )
        .await?;
        Ok(mapper::map_new_albums(dto))
    }

    /// 播放地址（`/api/song/enhance/player/url/v1`，**eapi 通道**）。
    ///
    /// `level` 是 NCM 客户端的音质档位（`standard` / `higher` / `exhigh` / `lossless` /
    /// `hires` / `jymaster` / `sky`）。`None` 时请求 `exhigh`（320k）——crate 缺省会回
    /// `standard`（128k），与「默认听得过去」不符。
    ///
    /// 走 [`client::song_url_v1`] 而不是 crate 的同名方法：后者用 crate 内置的默认客户端
    /// 指纹（`OS_PC`）发 eapi，而取流接口对那套指纹回风控（`-460`，实测表见
    /// [`client::EAPI_DEVICE_COOKIE`]）。通道仍是 eapi，只是把设备字段换成能过的一份。
    pub async fn song_url(
        state: &NcmState,
        id: i64,
        level: Option<String>,
    ) -> Result<SongUrlResult> {
        let level = level.unwrap_or_else(|| "exhigh".to_string());
        let cookie = state.cookie();
        let dto: response::SongUrlResponseDto = Self::call(
            state,
            Query::new().p("id", id).p("level", level),
            move |api, q| async move { client::song_url_v1(&api, &cookie, &q).await },
        )
        .await?;
        Ok(mapper::map_song_url(dto))
    }

    /// 播放地址（归一后的前端入口）：在 [`Self::song_url`] 的原始响应上取「首条可播项」。
    ///
    /// `None` = 不可播（值，不是错误）；`Some` 带服务端实际给出的 `level` / `br`，
    /// 前端据此展示真实音质（请求档位可能被账号权限降级）。
    pub async fn play_url(
        state: &NcmState,
        id: i64,
        level: Option<String>,
    ) -> Result<Option<PlayUrl>> {
        let result = Self::song_url(state, id, level).await?;
        Ok(mapper::map_play_url(result))
    }

    pub async fn song_detail(state: &NcmState, ids: Vec<i64>) -> Result<Vec<Song>> {
        let dto: response::SongDetailResponseDto =
            call!(state, Query::new().list("ids", &ids), song_detail).await?;
        Ok(mapper::map_songs(dto.songs))
    }

    pub async fn lyric(state: &NcmState, id: i64) -> Result<Lyric> {
        Self::lyric_from(state, id, LyricSource::Legacy).await
    }

    pub async fn lyric_new(state: &NcmState, id: i64) -> Result<Lyric> {
        Self::lyric_from(state, id, LyricSource::New).await
    }

    /// 两个歌词接口除端点外完全同形，取数 + 映射只写一份。
    async fn lyric_from(state: &NcmState, id: i64, source: LyricSource) -> Result<Lyric> {
        let dto: response::LyricResponseDto =
            Self::call(state, Query::new().p("id", id), |api, q| async move {
                match source {
                    LyricSource::Legacy => api.lyric(&q).await,
                    LyricSource::New => api.lyric_new(&q).await,
                }
            })
            .await?;
        Ok(mapper::map_lyric(dto))
    }

    pub async fn like(state: &NcmState, id: i64, like: Option<bool>) -> Result<()> {
        let _: response::LikeResponseDto =
            call!(state, Query::new().p("id", id).o("like", like), like).await?;
        Ok(())
    }

    pub async fn like_list(state: &NcmState, uid: i64) -> Result<LikeList> {
        let dto: response::LikeListResponseDto =
            call!(state, Query::new().p("uid", uid), likelist).await?;
        Ok(mapper::map_like_list(dto))
    }

    pub async fn recent_song(state: &NcmState, uid: i64) -> Result<RecentSongs> {
        let dto: response::RecentSongResponseDto =
            call!(state, Query::new().p("uid", uid), record_recent_song).await?;
        Ok(mapper::map_recent_songs(dto))
    }

    /// 听歌上报：写入云端「最近听过」（桌面端 `startplay` 日志，clientlog eapi）。
    ///
    /// `source_id` 是来源歌单 / 专辑 id（不知道就传 `None` → 上报为 `0`）。
    /// 请求方言（clientlog 域名 + eapi + 桌面端 cookie）全部封装在
    /// [`client::report_recent_play`]，所以这里只用 `call` 拿「取数 + 业务 code 校验」。
    pub async fn scrobble(state: &NcmState, id: i64, source_id: Option<i64>) -> Result<()> {
        let source_id = source_id.unwrap_or(0);
        let _: response::ScrobbleResponseDto =
            Self::call(state, Query::new(), |api, _q| async move {
                client::report_recent_play(&api, &state.cookie(), id, source_id).await
            })
            .await?;
        Ok(())
    }
}
