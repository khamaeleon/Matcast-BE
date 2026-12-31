// 앱이 쓰는 공개 읽기 API
//
// GET /health      상태 확인 (DB 연결 포함)
// GET /places      active 가게 + 출연 프로그램 뱃지 + 출연 목록 + 등록한 음식 사진 (5분 캐시, gzip)
// GET /programs    활성 프로그램 목록
// GET /privacy     개인정보처리방침 페이지
// GET /config      앱 설정(광고, 카카오 로그인을 쓸 수 있는지) — 앱을 켤 때 한 번 읽는다

import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

import { getAds } from '../ads/settings.js';
import { foodPhotoOf } from '../photos/store.js';

const gzipAsync = promisify(gzip);

// 출연 기록은 한 번만 훑어 가게별로 묶는다. 가게마다 하위 쿼리로 찾으면 4천 곳에서 6초가 넘는다(앱은 8초까지만 기다린다)
export const PLACES_SQL = `
  with visible as (
    select a.place_id, a.rank, a.menu,
           e.episode_no, e.title as episode_title, e.region, e.video_id,
           pr.id as program_id, pr.name as program_name, pr.short_name, pr.color, pr.sort_order
      from appearances a
      join episodes e on e.id = a.episode_id
      join programs pr on pr.id = e.program_id and pr.is_active
  ),
  badges as (
    select place_id,
           json_agg(json_build_object('id', program_id, 'shortName', short_name, 'color', color)
                    order by sort_order, program_id) as programs
      from (select distinct place_id, program_id, short_name, color, sort_order from visible) b
     group by place_id
  ),
  shows as (
    select place_id,
           json_agg(json_build_object(
                     'programId', program_id, 'programName', program_name,
                     'episodeNo', episode_no, 'episodeTitle', episode_title,
                     'region', region, 'videoId', video_id, 'rank', rank, 'menu', menu)
                    order by sort_order, program_id, episode_no desc) as appearances
      from visible
     group by place_id
  )
  select p.id, p.name, p.address, p.lat, p.lng, p.phone, p.kakao_place_id as "kakaoPlaceId",
         p.category, p.kakao_url as "kakaoUrl",
         p.food_photo, p.food_photo_credit,
         badges.programs, shows.appearances
    from places p
    join badges on badges.place_id = p.id
    join shows on shows.place_id = p.id
   where p.status = 'active'
   order by p.id`;

const PRIVACY = readFileSync(new URL('../privacy/page.html', import.meta.url), 'utf8');

export default async function publicRoutes(app, { query, logins = [] }) {
  app.get('/health', async () => {
    await query('select 1');
    return { ok: true };
  });

  // 개인정보처리방침 — 앱·구글 로그인 화면·스토어가 이 주소를 연다
  app.get('/privacy', async (_req, reply) => reply.type('text/html; charset=utf-8').header('cache-control', 'no-cache').header('x-content-type-options', 'nosniff').send(PRIVACY));

  app.get('/places', async (req, reply) => {
    reply.header('cache-control', 'public, max-age=300').header('vary', 'accept-encoding');
    const rows = await query(PLACES_SQL);
    const places = rows.map(({ food_photo: key, food_photo_credit: credit, ...p }) => ({ ...p, foodPhoto: foodPhotoOf(key, credit) }));
    // 2.6MB 라 줄여 보낸다(약 1/6). 앞단 nginx 는 JSON 을 압축하지 않는다
    if (!/\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) return places;
    reply.type('application/json; charset=utf-8').header('content-encoding', 'gzip');
    return gzipAsync(JSON.stringify(places));
  });

  app.get('/config', async (_req, reply) => {
    reply.header('cache-control', 'no-cache');
    // logins: 고를 수 있는 로그인. login 은 카카오 버튼만 있는 예전 앱(1.0.7 까지)이 읽는다
    return { ads: await getAds(query), login: logins.includes('kakao'), logins };
  });

  app.get('/programs', async () =>
    query('select id, name from programs where is_active order by sort_order, id'));
}
