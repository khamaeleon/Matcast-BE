// 앱이 쓰는 공개 읽기 API
//
// GET /health      상태 확인 (DB 연결 포함)
// GET /places      active 가게 + 출연 프로그램 뱃지 + 출연 목록 + 등록한 음식 사진 (5분 캐시)
// GET /programs    활성 프로그램 목록
// GET /config      앱 설정(광고) — 앱을 켤 때 한 번 읽는다

import { getAds } from '../ads/settings.js';
import { foodPhotoOf } from '../photos/store.js';

const PLACES_SQL = `
  with visible as (
    select a.place_id, a.rank, a.menu,
           e.episode_no, e.title as episode_title, e.region, e.video_id,
           pr.id as program_id, pr.name as program_name, pr.short_name, pr.color, pr.sort_order
      from appearances a
      join episodes e on e.id = a.episode_id
      join programs pr on pr.id = e.program_id and pr.is_active
  )
  select p.id, p.name, p.address, p.lat, p.lng, p.phone, p.kakao_place_id as "kakaoPlaceId",
         p.category, p.kakao_url as "kakaoUrl",
         p.food_photo, p.food_photo_credit,
         (select json_agg(json_build_object('id', b.program_id, 'shortName', b.short_name, 'color', b.color)
                          order by b.sort_order, b.program_id)
            from (select distinct program_id, short_name, color, sort_order
                    from visible v where v.place_id = p.id) b) as programs,
         (select json_agg(json_build_object(
                   'programId', v.program_id, 'programName', v.program_name,
                   'episodeNo', v.episode_no, 'episodeTitle', v.episode_title,
                   'region', v.region, 'videoId', v.video_id, 'rank', v.rank, 'menu', v.menu)
                   order by v.sort_order, v.program_id, v.episode_no desc)
            from visible v where v.place_id = p.id) as appearances
    from places p
   where p.status = 'active'
     and exists (select 1 from visible v where v.place_id = p.id)
   order by p.id`;

export default async function publicRoutes(app, { query }) {
  app.get('/health', async () => {
    await query('select 1');
    return { ok: true };
  });

  app.get('/places', async (_req, reply) => {
    reply.header('cache-control', 'public, max-age=300');
    const rows = await query(PLACES_SQL);
    return rows.map(({ food_photo: key, food_photo_credit: credit, ...p }) => ({ ...p, foodPhoto: foodPhotoOf(key, credit) }));
  });

  app.get('/config', async (_req, reply) => {
    reply.header('cache-control', 'no-cache');
    return { ads: await getAds(query) };
  });

  app.get('/programs', async () =>
    query('select id, name from programs where is_active order by sort_order, id'));
}
