// 가게 후기
//
// GET    /places/:id/reviews?before=  로그인하면 후기, 아니면 개수 + 뜻 없는 글자로 바꾼 2개(locked)
// POST   /places/:id/reviews {body, photos?}  쓰기. photos 는 먼저 올린 사진의 키(순서대로, 최대 5장)
// PATCH  /reviews/:id {body, photos?}         내 글 고치기. photos 가 없으면(예전 앱) 사진은 그대로 둔다
// DELETE /reviews/:id                         내 글 지우기
// POST   /review-photos {large, thumb}        사진 올리기(base64 JPEG) → { key, url, thumbUrl }
// GET    /review-photos/<키>.jpg · <키>-s.jpg  로그인한 사람만, 보이는 후기의 사진과 내가 올린 사진만
// POST   /reviews/:id/report {reason} 신고 · POST /reviews/:id/block 이 글쓴이의 글을 모두 안 보기
import { randomBytes } from 'node:crypto';

import { requireUser, userOf } from '../auth/session.js';
import { parseBody, PHOTOS_MAX, PREVIEWS, removeFiles, scramble, syncReward } from '../reviews/store.js';

const PAGE = 20;
const PER_DAY = 20;
const PHOTOS_PER_DAY = PER_DAY * PHOTOS_MAX;
export const REPORT_REASONS = ['spam', 'abuse', 'privacy', 'other'];
const PHOTO_KEYS = "(select coalesce(json_agg(x.key order by x.position), '[]') from review_photos x where x.review_id = r.id)";
const SELECT = `select r.id, r.place_id, r.user_id, u.nickname, r.body, r.created_at, r.updated_at, ${PHOTO_KEYS} as photos from reviews r join users u on u.id = r.user_id`;
const NOT_BLOCKED = 'not exists (select 1 from user_blocks b where b.user_id = $2 and b.blocked_id = r.user_id)';

const photoOf = (key) => ({ key, url: `/review-photos/${key}.jpg`, thumbUrl: `/review-photos/${key}-s.jpg` });
const item = (r, me) => ({ id: r.id, nickname: r.nickname, body: r.body, photos: r.photos.map(photoOf), createdAt: r.created_at, edited: r.updated_at !== null, mine: r.user_id === me });
/** 요청의 사진 키 목록. 보내지 않았으면 null, 모양이 다르거나 너무 많으면 undefined */
const keysOf = (v) => {
  if (v === undefined) return null;
  const ok = Array.isArray(v) && v.length <= PHOTOS_MAX && new Set(v).size === v.length && v.every((k) => typeof k === 'string' && /^[0-9a-f]{32}$/.test(k));
  return ok ? v : undefined;
};
const idOf = (v) => (/^\d{1,15}$/.test(String(v)) ? Number(v) : 0);

/** loginReady: 카카오 로그인을 쓸 수 있는지 — 카카오 버튼만 있는 예전 앱(1.0.7 까지)이 읽는다. 새 앱은 GET /config 의 logins */
export default async function reviewRoutes(app, { query, photos, loginReady = false }) {
  const auth = requireUser(query);
  const missing = (reply) => reply.code(404).send({ error: '없는 후기예요' });
  const load = async (id, me) => item((await query(`${SELECT} where r.id = $1`, [id]))[0], me);
  /** 이 사람이 올렸고 다른 후기에 붙지 않은 사진뿐인지 */
  const usable = async (keys, userId, reviewId = null) => {
    if (!keys?.length) return true;
    const [{ n }] = await query('select count(*)::int as n from review_photos where key = any($1) and user_id = $2 and (review_id is null or review_id = $3)', [keys, userId, reviewId]);
    return n === keys.length;
  };
  const badPhotos = (reply) => reply.code(400).send({ error: '사진을 다시 골라 주세요' });
  const attach = (keys, userId, reviewId) =>
    query('update review_photos set review_id = $3, position = array_position($1::text[], key) where key = any($1) and user_id = $2 and (review_id is null or review_id = $3)', [keys, userId, reviewId]);

  app.post('/review-photos', { preHandler: auth }, async (req, reply) => {
    const [large, thumb] = [req.body?.large, req.body?.thumb].map((v) => Buffer.from(typeof v === 'string' ? v : '', 'base64'));
    const error = photos.check(large, thumb);
    if (error) return reply.code(400).send({ error });
    const [{ n }] = await query("select count(*)::int as n from review_photos where user_id = $1 and created_at > now() - interval '1 day'", [req.user.id]);
    if (n >= PHOTOS_PER_DAY) return reply.code(429).send({ error: '오늘은 사진을 더 올릴 수 없어요' });
    // 올려만 두고 하루가 지나도록 후기에 붙이지 않은 사진은 버린다
    const old = await query("delete from review_photos where user_id = $1 and review_id is null and created_at < now() - interval '1 day' returning key", [req.user.id]);
    await removeFiles(photos, old.map((p) => p.key), req.log);
    const key = await photos.save(large, thumb, randomBytes(16).toString('hex'));
    await query('insert into review_photos (key, user_id) values ($1, $2)', [key, req.user.id]);
    return reply.code(201).send(photoOf(key));
  });

  app.get('/review-photos/:file', { preHandler: auth }, async (req, reply) => {
    const { file } = req.params;
    const [ok] = await query(`select 1 from review_photos p left join reviews r on r.id = p.review_id
                               where p.key = $1 and (r.status = 'active' or p.user_id = $2)`, [file.slice(0, 32), req.user.id]);
    const buf = ok ? await photos.read(file) : null;
    if (!buf) return reply.code(404).send({ error: '없는 사진이에요' });
    return reply.type('image/jpeg').header('cache-control', 'private, max-age=86400').header('x-content-type-options', 'nosniff').send(buf);
  });

  app.get('/places/:id/reviews', async (req, reply) => {
    reply.header('cache-control', 'private, no-store');
    const placeId = idOf(req.params.id);
    const user = await userOf(query, req);
    if (user === undefined) return reply.code(401).send({ error: '다시 로그인해 주세요' });
    if (!user) {
      const [{ count }] = await query("select count(*)::int as count from reviews where place_id = $1 and status = 'active'", [placeId]);
      const rows = await query(`select body from reviews where place_id = $1 and status = 'active' order by id desc limit ${PREVIEWS}`, [placeId]);
      return { locked: true, loginReady, count, previews: rows.map((r) => scramble(r.body)) };
    }
    const before = idOf(req.query.before);
    const [{ count }] = await query(`select count(*)::int as count from reviews r where r.place_id = $1 and r.status = 'active' and ${NOT_BLOCKED}`, [placeId, user.id]);
    const rows = await query(`${SELECT} where r.place_id = $1 and r.status = 'active' and ${NOT_BLOCKED} ${before ? 'and r.id < $3' : ''} order by r.id desc limit ${PAGE + 1}`,
      before ? [placeId, user.id, before] : [placeId, user.id]);
    const list = rows.slice(0, PAGE);
    // reward: 이 가게에서 아직 받을 수 있는 포인트 — 'all' 후기·사진 모두, 'photo' 사진만 더하면, 'done' 다 했음
    const [ev] = await query("select status, with_photo from reward_events where user_id = $1 and place_id = $2 and status <> 'cancelled'", [user.id, placeId]);
    const reward = !ev ? 'all' : ev.status === 'pending' && !ev.with_photo ? 'photo' : 'done';
    return { locked: false, count, reward, reviews: list.map((r) => item(r, user.id)), next: rows.length > PAGE ? list[PAGE - 1].id : null };
  });

  app.post('/places/:id/reviews', { preHandler: auth }, async (req, reply) => {
    const placeId = idOf(req.params.id);
    const { body, error } = parseBody(req.body?.body);
    if (error) return reply.code(400).send({ error });
    const keys = keysOf(req.body?.photos);
    if (keys === undefined || !(await usable(keys, req.user.id))) return badPhotos(reply);
    const [place] = await query("select id from places where id = $1 and status = 'active'", [placeId]);
    if (!place) return reply.code(404).send({ error: '없는 가게예요' });
    const [n] = await query(`select count(*)::int as day, count(*) filter (where created_at > now() - interval '30 seconds')::int as just
                               from reviews where user_id = $1 and created_at > now() - interval '1 day'`, [req.user.id]);
    if (n.just) return reply.code(429).send({ error: '조금 뒤에 다시 써 주세요' });
    if (n.day >= PER_DAY) return reply.code(429).send({ error: `후기는 하루에 ${PER_DAY}개까지 쓸 수 있어요` });
    const [r] = await query('insert into reviews (place_id, user_id, body) values ($1, $2, $3) returning id', [placeId, req.user.id, body]);
    if (keys?.length) await attach(keys, req.user.id, r.id);
    await syncReward(query, req.user.id, placeId);
    return reply.code(201).send(await load(r.id, req.user.id));
  });

  app.patch('/reviews/:id', { preHandler: auth }, async (req, reply) => {
    const { body, error } = parseBody(req.body?.body);
    if (error) return reply.code(400).send({ error });
    const id = idOf(req.params.id);
    const keys = keysOf(req.body?.photos);
    if (keys === undefined || !(await usable(keys, req.user.id, id))) return badPhotos(reply);
    const [r] = await query("update reviews set body = $3, updated_at = now() where id = $1 and user_id = $2 and status = 'active' returning id, place_id", [id, req.user.id, body]);
    if (!r) return missing(reply);
    if (keys) {
      await attach(keys, req.user.id, id);
      const gone = await query('delete from review_photos where review_id = $1 and key <> all($2) returning key', [id, keys]);
      await removeFiles(photos, gone.map((p) => p.key), req.log);
      await syncReward(query, req.user.id, r.place_id);
    }
    return load(id, req.user.id);
  });

  app.delete('/reviews/:id', { preHandler: auth }, async (req, reply) => {
    const files = await query('select key from review_photos where review_id = $1 and user_id = $2', [idOf(req.params.id), req.user.id]);
    const [r] = await query('delete from reviews where id = $1 and user_id = $2 returning place_id', [idOf(req.params.id), req.user.id]);
    if (!r) return missing(reply);
    await removeFiles(photos, files.map((f) => f.key), req.log);
    await syncReward(query, req.user.id, r.place_id);
    return { ok: true };
  });

  app.post('/reviews/:id/report', { preHandler: auth }, async (req, reply) => {
    if (!REPORT_REASONS.includes(req.body?.reason)) return reply.code(400).send({ error: '신고 이유를 골라 주세요' });
    const [r] = await query("select id from reviews where id = $1 and user_id <> $2 and status = 'active'", [idOf(req.params.id), req.user.id]);
    if (!r) return missing(reply);
    await query('insert into review_reports (review_id, user_id, reason) values ($1, $2, $3) on conflict do nothing', [r.id, req.user.id, req.body.reason]);
    return { ok: true };
  });

  app.post('/reviews/:id/block', { preHandler: auth }, async (req, reply) => {
    const [r] = await query('select user_id from reviews where id = $1 and user_id <> $2', [idOf(req.params.id), req.user.id]);
    if (!r) return missing(reply);
    await query('insert into user_blocks (user_id, blocked_id) values ($1, $2) on conflict do nothing', [req.user.id, r.user_id]);
    return { ok: true };
  });
}

/** 어드민 '후기 관리' — 로그인 확인은 부르는 쪽(admin.js)이 한다 */
export function registerReviewAdmin(api, { query, photos }) {
  // 숨긴 후기의 사진도 확인할 수 있게 어드민 토큰으로 따로 내려준다
  api.get('/review-photos/:file', async (req, reply) => {
    const buf = await photos.read(req.params.file);
    if (!buf) return reply.code(404).send({ error: '없는 사진이에요' });
    return reply.type('image/jpeg').header('cache-control', 'private, no-store').header('x-content-type-options', 'nosniff').send(buf);
  });
  api.get('/reviews', async (req) => {
    const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
    const where = { reported: 'where exists (select 1 from review_reports x where x.review_id = r.id)', hidden: "where r.status = 'hidden'" }[req.query.filter] ?? '';
    const [{ total }] = await query(`select count(*)::int as total from reviews r ${where}`);
    const rows = await query(`
      select r.id, r.body, r.status, r.created_at, u.nickname, p.name as place_name, ${PHOTO_KEYS} as photos,
             (select coalesce(json_agg(x.reason order by x.created_at), '[]') from review_reports x where x.review_id = r.id) as reasons
        from reviews r join users u on u.id = r.user_id join places p on p.id = r.place_id ${where}
       order by r.id desc limit 50 offset $1`, [(page - 1) * 50]);
    return { total, page, pageSize: 50, items: rows.map((r) => ({ id: r.id, body: r.body, status: r.status, createdAt: r.created_at, nickname: r.nickname, placeName: r.place_name, reasons: r.reasons, photos: r.photos })) };
  });
  // 보이기로 하면(신고를 확인했더니 문제없음 포함) 신고 기록을 지운다
  api.patch('/reviews/:id', async (req, reply) => {
    const status = req.body?.status;
    if (!['active', 'hidden'].includes(status)) return reply.code(400).send({ error: '상태는 active · hidden 중 하나예요' });
    const [r] = await query('update reviews set status = $2 where id = $1 returning id, user_id, place_id', [idOf(req.params.id), status]);
    if (!r) return reply.code(404).send({ error: '없는 후기예요' });
    if (status === 'active') await query('delete from review_reports where review_id = $1', [r.id]);
    await syncReward(query, r.user_id, r.place_id);
    req.log.info({ review: r.id, status }, '어드민 후기 상태 변경');
    return { ok: true };
  });
}
