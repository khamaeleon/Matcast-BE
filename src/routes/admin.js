// 어드민: GET /admin(페이지) + /admin/api/*(로그인 후). 가게 검색(카카오)·등록·목록·수정.
// 등록·수정한 것은 출연 source = 'admin', 가게 admin_edited = true — 수집 스크립트를 다시 돌려도 지워지거나 덮이지 않는다.
import { readFile } from 'node:fs/promises';

import { getAds, parseAds, saveAds } from '../ads/settings.js';
import { createToken, passwordOk, tokenOk } from '../admin/auth.js';
import { frameAncestors, hubOrigins } from '../admin/hub.js';
import { CHUNK_MAX } from '../download/store.js';
import { docToPlace } from '../kakao/match.js';
import { foodPhotoOf } from '../photos/store.js';
import { registerFoodPhotoAdmin } from './foodPhotos.js';
import { registerReviewAdmin } from './reviews.js';

const PAGE_HTML = new URL('../../admin/index.html', import.meta.url);
const LOGO_PNG = new URL('../../admin/logo.png', import.meta.url);
const STATUSES = ['active', 'hidden', 'closed'];
const PAGE_SIZE = 50;
/** 어드민 오른쪽 휴대폰 미리보기에 띄울 앱 웹 버전(Matcast-FE 웹 컨테이너). .env WEB_APP_URL 로 바꾼다 */
export const DEFAULT_WEB_APP_URL = 'https://matcast.adpilot.co.kr';

const bad = (reply, message) => reply.code(400).send({ error: message });
const text = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
/** 주소 앞 두 마디(서울 중구) — 새 회차의 지역 기본값 */
const regionOf = (address) => (address ? address.split(/\s+/).slice(0, 2).join(' ') : null);

/**
 * @param {{ query: Function, password?: string, kakaoJsKey?: string, webAppUrl?: string, searchKakao?: (q: string) => Promise<object[]>, hubs?: string[] }} opts
 */
export default async function adminRoutes(app, { query, password = '', kakaoJsKey = '', webAppUrl = DEFAULT_WEB_APP_URL, searchKakao = null, apkStore = null, foodPhotoStore = null, reviewPhotoStore, hubs = hubOrigins(process.env.ADMIN_HUB_ORIGINS) }) {
  const html = await readFile(PAGE_HTML, 'utf8');
  const logo = await readFile(LOGO_PNG);
  app.get('/admin/logo.png', async (_req, reply) => reply.type('image/png').header('cache-control', 'no-cache').send(logo));
  const csp = frameAncestors(hubs);
  app.get('/admin', async (_req, reply) => reply.type('text/html; charset=utf-8').header('cache-control', 'no-store').header('content-security-policy', csp).send(html));

  app.post('/admin/api/login', async (req, reply) => {
    if (!password) return reply.code(503).send({ error: '서버 .env 에 ADMIN_PASSWORD 가 없어 어드민을 쓸 수 없어요' });
    if (!passwordOk(password, req.body?.password)) {
      await new Promise((r) => setTimeout(r, 400)); // 무작위 대입을 느리게
      return reply.code(401).send({ error: '비밀번호가 맞지 않아요' });
    }
    return { token: createToken(password) };
  });

  // 아래 API 는 로그인 토큰이 있어야 한다
  app.register(async (api) => {
    api.addHook('onRequest', async (req, reply) => {
      const token = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
      if (!tokenOk(password, token)) return reply.code(401).send({ error: '다시 로그인해 주세요' });
    });

    api.get('/config', async () => ({ kakaoJsKey, webAppUrl }));

    // ───── 앱 광고(AdMob) ─────
    api.get('/ads', async () => ({ ads: await getAds(query) }));
    api.put('/ads', async (req, reply) => {
      const { ads, error } = parseAds(req.body);
      if (error) return bad(reply, error);
      await saveAds(query, ads);
      req.log.info({ ads }, '어드민 광고 설정 저장');
      return { ok: true, ads };
    });

    // ───── 테스트 APK 배포 (조각 업로드 — 앞단 nginx 기본 1MB 요청 제한 때문) ─────
    api.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: CHUNK_MAX + 1024 }, (_req, body, done) => done(null, body));
    api.get('/apk', async () => ({ apk: apkStore ? await apkStore.current() : null }));
    api.post('/apk/start', async (req, reply) => {
      const r = await apkStore.start({ size: req.body?.size, version: req.body?.version });
      return r.error ? bad(reply, r.error) : r;
    });
    api.put('/apk/chunk', async (req, reply) => {
      const r = await apkStore.append(String(req.query.id ?? ''), Number(req.query.offset), req.body);
      return r.error ? bad(reply, r.error) : r;
    });
    api.post('/apk/finish', async (req, reply) => {
      const r = await apkStore.finish(String(req.body?.id ?? ''));
      if (r.error) return bad(reply, r.error);
      req.log.info({ apk: r.meta }, '어드민 APK 올림');
      return { ok: true, apk: r.meta };
    });

    registerReviewAdmin(api, { query, photos: reviewPhotoStore });
    if (foodPhotoStore) registerFoodPhotoAdmin(api, { query, store: foodPhotoStore });

    api.get('/programs', async () => {
      const rows = await query(`
        select pr.id, pr.name, pr.short_name, pr.color, pr.is_active, count(distinct a.place_id)::int as place_count
          from programs pr
          left join episodes e on e.program_id = pr.id
          left join appearances a on a.episode_id = e.id
         group by pr.id order by pr.sort_order, pr.id`);
      return rows.map((r) => ({ id: r.id, name: r.name, shortName: r.short_name, color: r.color, isActive: r.is_active, placeCount: r.place_count }));
    });

    api.get('/search', async (req, reply) => {
      const q = text(req.query.q);
      if (!q) return bad(reply, '검색어를 넣어 주세요');
      if (!searchKakao) return reply.code(503).send({ error: '서버 .env 에 KAKAO_REST_KEY 가 없어 검색할 수 없어요' });
      const places = (await searchKakao(q)).map(docToPlace);
      const ids = places.map((p) => p.kakaoPlaceId);
      const known = ids.length ? await query('select id, kakao_place_id from places where kakao_place_id = any($1)', [ids]) : [];
      const idOf = new Map(known.map((r) => [r.kakao_place_id, r.id]));
      return places.map((p) => ({ ...p, registeredId: idOf.get(p.kakaoPlaceId) ?? null }));
    });

    api.get('/places', async (req) => {
      const { program, status, q, photo } = req.query;
      const page = Math.max(1, Number(req.query.page) || 1);
      const where = [];
      const params = [];
      if (program) {
        params.push(program);
        where.push(`exists (select 1 from appearances a join episodes e on e.id = a.episode_id where a.place_id = p.id and e.program_id = $${params.length})`);
      }
      if (STATUSES.includes(status)) {
        params.push(status);
        where.push(`p.status = $${params.length}`);
      }
      if (photo === 'none') where.push('p.food_photo is null');
      if (text(q)) {
        params.push(`%${text(q)}%`);
        where.push(`(p.name ilike $${params.length} or p.address ilike $${params.length})`);
      }
      const w = where.length ? `where ${where.join(' and ')}` : '';
      const [{ total }] = await query(`select count(*)::int as total from places p ${w}`, params);
      const rows = await query(`
        select p.id, p.name, p.address, p.status, p.lat, p.lng, p.admin_edited, p.food_photo is not null as has_food_photo,
               coalesce(json_agg(json_build_object('programId', e.program_id, 'episodeNo', e.episode_no, 'rank', a.rank, 'menu', a.menu)
                        order by e.program_id, e.episode_no) filter (where a.id is not null), '[]') as appearances
          from places p
          left join appearances a on a.place_id = p.id
          left join episodes e on e.id = a.episode_id
          ${w}
         group by p.id
         order by p.updated_at desc, p.id desc
         limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`, params);
      return { items: rows.map(listItem), total, page, pageSize: PAGE_SIZE };
    });

    api.get('/places/:id', async (req, reply) => {
      const place = await loadPlace(Number(req.params.id));
      return place ?? reply.code(404).send({ error: '없는 가게예요' });
    });

    api.post('/places', async (req, reply) => {
      const p = req.body?.place ?? {};
      const apps = req.body?.appearances ?? [];
      const err = (await checkAppearances(apps, true)) ?? checkPlace(p, true);
      if (err) return bad(reply, err);
      const v = placeValues(p);
      let id;
      if (v.kakao_place_id) {
        const [row] = await query(`
          insert into places (name, address, lat, lng, phone, category, kakao_url, kakao_place_id, status, note, admin_edited)
          values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true)
          on conflict (kakao_place_id) do update set admin_edited = true, updated_at = now()
          returning id`, [v.name, v.address, v.lat, v.lng, v.phone, v.category, v.kakao_url, v.kakao_place_id, v.status ?? 'active', v.note]);
        id = row.id;
      } else {
        const [row] = await query(`
          insert into places (name, address, lat, lng, phone, category, kakao_url, status, note, admin_edited)
          values ($1, $2, $3, $4, $5, $6, $7, $8, $9, true) returning id`,
          [v.name, v.address, v.lat, v.lng, v.phone, v.category, v.kakao_url, v.status ?? 'active', v.note]);
        id = row.id;
      }
      await addAppearances(id, apps, v.address);
      return reply.code(201).send({ id });
    });

    api.patch('/places/:id', async (req, reply) => {
      const id = Number(req.params.id);
      const [cur] = await query('select id, address from places where id = $1', [id]);
      if (!cur) return reply.code(404).send({ error: '없는 가게예요' });
      const p = req.body?.place ?? {};
      const apps = req.body?.appearances;
      const err = checkPlace(p, false) ?? (apps ? await checkAppearances(apps, false) : null);
      if (err) return bad(reply, err);

      const v = placeValues(p);
      const sets = [];
      const params = [];
      for (const [col, val] of Object.entries(v)) {
        if (val === undefined || col === 'kakao_place_id') continue;
        params.push(val);
        sets.push(`${col} = $${params.length}`);
      }
      params.push(id);
      await query(`update places set ${[...sets, 'admin_edited = true', 'updated_at = now()'].join(', ')} where id = $${params.length}`, params);
      if (apps) {
        // 출연 목록은 통째로 바꾼다(지운 출연은 사라지고, 남은 출연은 어드민 것으로 — 다시 가져와도 유지)
        await query('delete from appearances where place_id = $1', [id]);
        await addAppearances(id, apps, v.address ?? cur.address);
      }
      return loadPlace(id);
    });
  }, { prefix: '/admin/api' });

  // ───── 도우미 ─────

  function checkPlace(p, creating) {
    if (creating && !text(p.name)) return '가게 이름이 없어요';
    if (p.name !== undefined && !text(p.name)) return '가게 이름이 없어요';
    if (p.status !== undefined && !STATUSES.includes(p.status)) return '상태는 active · hidden · closed 중 하나예요';
    const lat = num(p.lat);
    const lng = num(p.lng);
    if (creating && (lat === null || lng === null)) return '지도 위치가 없어요 — 검색 결과에서 가게를 골라 주세요';
    if (lat !== null && !(lat >= 33 && lat <= 39)) return '위도가 한국 범위가 아니에요';
    if (lng !== null && !(lng >= 124 && lng <= 132)) return '경도가 한국 범위가 아니에요';
    return null;
  }

  async function checkAppearances(apps, requireOne) {
    if (!Array.isArray(apps)) return '출연 정보 형식이 맞지 않아요';
    if (requireOne && apps.length === 0) return '어느 프로그램 몇 회에 나왔는지 하나 이상 넣어 주세요';
    const programs = new Set((await query('select id from programs')).map((r) => r.id));
    for (const a of apps) {
      if (!programs.has(a.programId)) return `없는 프로그램이에요: ${a.programId}`;
      if (!Number.isInteger(Number(a.episodeNo)) || Number(a.episodeNo) < 0) return '회차는 0 이상의 정수예요(모르면 0)';
      if (a.rank !== null && a.rank !== undefined && a.rank !== '' && !(Number.isInteger(Number(a.rank)) && Number(a.rank) >= 1)) return '순위는 1 이상의 정수예요';
    }
    return null;
  }

  /** 들어온 값만 컬럼으로(undefined = 안 바꿈) */
  function placeValues(p) {
    const pick = (k, f) => (p[k] === undefined ? undefined : f(p[k]));
    return {
      name: pick('name', text), address: pick('address', text), lat: pick('lat', num), lng: pick('lng', num),
      phone: pick('phone', text), category: pick('category', text), kakao_url: pick('kakaoUrl', text),
      kakao_place_id: pick('kakaoPlaceId', text), status: pick('status', (s) => s), note: pick('note', text),
    };
  }

  async function addAppearances(placeId, apps, address) {
    const names = new Map((await query('select id, name from programs')).map((r) => [r.id, r.name]));
    for (const a of apps) {
      const no = Number(a.episodeNo);
      const title = no === 0 ? '회차 정보 없음' : `${names.get(a.programId)} ${no}회`;
      const region = text(a.region) ?? (no === 0 ? '회차 미확인' : regionOf(address) ?? '지역 미확인');
      await query(`insert into episodes (program_id, episode_no, title, region) values ($1, $2, $3, $4)
                   on conflict (program_id, episode_no) do nothing`, [a.programId, no, text(a.episodeTitle) ?? title, region]);
      await query(`
        insert into appearances (place_id, episode_id, rank, menu, source)
        values ($1, (select id from episodes where program_id = $2 and episode_no = $3), $4, $5, 'admin')
        on conflict (place_id, episode_id) do update set rank = excluded.rank, menu = excluded.menu, source = 'admin'`,
        [placeId, a.programId, no, num(a.rank), text(a.menu)]);
    }
  }

  async function loadPlace(id) {
    const [p] = await query(`select id, name, address, lat, lng, phone, category, kakao_url, kakao_place_id, status, note, admin_edited, food_photo, food_photo_credit
                               from places where id = $1`, [id]);
    if (!p) return null;
    const apps = await query(`
      select e.program_id, e.episode_no, e.title, e.region, a.rank, a.menu, a.source
        from appearances a join episodes e on e.id = a.episode_id
       where a.place_id = $1 order by e.program_id, e.episode_no`, [id]);
    return {
      id: p.id, name: p.name, address: p.address, lat: p.lat, lng: p.lng, phone: p.phone, category: p.category,
      kakaoUrl: p.kakao_url, kakaoPlaceId: p.kakao_place_id, status: p.status, note: p.note, adminEdited: p.admin_edited,
      foodPhoto: foodPhotoOf(p.food_photo, p.food_photo_credit),
      appearances: apps.map((a) => ({ programId: a.program_id, episodeNo: a.episode_no, episodeTitle: a.title, region: a.region, rank: a.rank, menu: a.menu, source: a.source })),
    };
  }
}

const listItem = (r) => ({
  id: r.id, name: r.name, address: r.address, status: r.status, lat: r.lat, lng: r.lng, adminEdited: r.admin_edited, hasFoodPhoto: r.has_food_photo,
  appearances: typeof r.appearances === 'string' ? JSON.parse(r.appearances) : r.appearances,
});
