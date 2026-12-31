// 가게 후기
//
// GET    /places/:id/reviews?before=  로그인하면 후기, 아니면 개수 + 뜻 없는 글자로 바꾼 2개(locked)
// POST   /places/:id/reviews {body}   쓰기
// PATCH·DELETE /reviews/:id           내 글 고치기·지우기
// POST   /reviews/:id/report {reason} 신고 · POST /reviews/:id/block 이 글쓴이의 글을 모두 안 보기
import { requireUser, userOf } from '../auth/session.js';
import { parseBody, PREVIEWS, scramble, syncReward } from '../reviews/store.js';

const PAGE = 20;
const PER_DAY = 20;
export const REPORT_REASONS = ['spam', 'abuse', 'privacy', 'other'];
const SELECT = 'select r.id, r.place_id, r.user_id, u.nickname, r.body, r.created_at, r.updated_at from reviews r join users u on u.id = r.user_id';
const NOT_BLOCKED = 'not exists (select 1 from user_blocks b where b.user_id = $2 and b.blocked_id = r.user_id)';

const item = (r, me) => ({ id: r.id, nickname: r.nickname, body: r.body, createdAt: r.created_at, edited: r.updated_at !== null, mine: r.user_id === me });
const idOf = (v) => (/^\d{1,15}$/.test(String(v)) ? Number(v) : 0);

/** loginReady: 카카오 로그인을 쓸 수 있는지 — 앱이 로그인 버튼을 보여 줄지 정한다 */
export default async function reviewRoutes(app, { query, loginReady = false }) {
  const auth = requireUser(query);
  const missing = (reply) => reply.code(404).send({ error: '없는 후기예요' });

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
    return { locked: false, count, reviews: list.map((r) => item(r, user.id)), next: rows.length > PAGE ? list[PAGE - 1].id : null };
  });

  app.post('/places/:id/reviews', { preHandler: auth }, async (req, reply) => {
    const placeId = idOf(req.params.id);
    const { body, error } = parseBody(req.body?.body);
    if (error) return reply.code(400).send({ error });
    const [place] = await query("select id from places where id = $1 and status = 'active'", [placeId]);
    if (!place) return reply.code(404).send({ error: '없는 가게예요' });
    const [n] = await query(`select count(*)::int as day, count(*) filter (where created_at > now() - interval '30 seconds')::int as just
                               from reviews where user_id = $1 and created_at > now() - interval '1 day'`, [req.user.id]);
    if (n.just) return reply.code(429).send({ error: '조금 뒤에 다시 써 주세요' });
    if (n.day >= PER_DAY) return reply.code(429).send({ error: `후기는 하루에 ${PER_DAY}개까지 쓸 수 있어요` });
    const [r] = await query('insert into reviews (place_id, user_id, body) values ($1, $2, $3) returning *', [placeId, req.user.id, body]);
    await syncReward(query, req.user.id, placeId);
    return reply.code(201).send(item({ ...r, nickname: req.user.nickname }, req.user.id));
  });

  app.patch('/reviews/:id', { preHandler: auth }, async (req, reply) => {
    const { body, error } = parseBody(req.body?.body);
    if (error) return reply.code(400).send({ error });
    const [r] = await query("update reviews set body = $3, updated_at = now() where id = $1 and user_id = $2 and status = 'active' returning *", [idOf(req.params.id), req.user.id, body]);
    return r ? item({ ...r, nickname: req.user.nickname }, req.user.id) : missing(reply);
  });

  app.delete('/reviews/:id', { preHandler: auth }, async (req, reply) => {
    const [r] = await query('delete from reviews where id = $1 and user_id = $2 returning place_id', [idOf(req.params.id), req.user.id]);
    if (!r) return missing(reply);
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
export function registerReviewAdmin(api, { query }) {
  api.get('/reviews', async (req) => {
    const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
    const where = { reported: 'where exists (select 1 from review_reports x where x.review_id = r.id)', hidden: "where r.status = 'hidden'" }[req.query.filter] ?? '';
    const [{ total }] = await query(`select count(*)::int as total from reviews r ${where}`);
    const rows = await query(`
      select r.id, r.body, r.status, r.created_at, u.nickname, p.name as place_name,
             (select coalesce(json_agg(x.reason order by x.created_at), '[]') from review_reports x where x.review_id = r.id) as reasons
        from reviews r join users u on u.id = r.user_id join places p on p.id = r.place_id ${where}
       order by r.id desc limit 50 offset $1`, [(page - 1) * 50]);
    return { total, page, pageSize: 50, items: rows.map((r) => ({ id: r.id, body: r.body, status: r.status, createdAt: r.created_at, nickname: r.nickname, placeName: r.place_name, reasons: r.reasons })) };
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
