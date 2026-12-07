//! 歌手域：详情（含热门歌曲） / 专辑分页 / 热门歌手。

use ncm_api_rs::Query;

use super::{call, NcmService};
use crate::model::entity::{Artist, ArtistAlbumPage, ArtistDetail};
use crate::model::error::Result;
use crate::model::{mapper, response};
use crate::netease::client::QueryExt;
use crate::netease::NcmState;

impl NcmService {
    /// 歌手详情：`/api/v1/artist/{id}` 一次返回歌手本体 + `hotSongs`。
    pub async fn artist_detail(state: &NcmState, id: i64) -> Result<ArtistDetail> {
        let dto: response::ArtistDetailResponseDto =
            call!(state, Query::new().p("id", id), artists).await?;
        Ok(mapper::map_artist_detail(dto))
    }

    pub async fn artist_albums(
        state: &NcmState,
        id: i64,
        limit: Option<i64>,
        offset: Option<i64>,
    ) -> Result<ArtistAlbumPage> {
        let dto: response::ArtistAlbumResponseDto = call!(
            state,
            Query::new()
                .p("id", id)
                .o("limit", limit)
                .o("offset", offset),
            artist_album
        )
        .await?;
        Ok(mapper::map_artist_albums(dto))
    }

    /// 热门歌手（`/api/artist/top`，公开接口，不要求登录）。
    pub async fn top_artists(
        state: &NcmState,
        limit: Option<i64>,
        offset: Option<i64>,
    ) -> Result<Vec<Artist>> {
        let dto: response::TopArtistsResponseDto = call!(
            state,
            Query::new().o("limit", limit).o("offset", offset),
            top_artists
        )
        .await?;
        Ok(mapper::map_top_artists(dto))
    }
}
