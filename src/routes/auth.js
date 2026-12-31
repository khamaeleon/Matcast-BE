// 앱 로그인·내 정보
//
// GET  /auth/<kakao|google>/start?challenge=  로그인 화면으로 보낸다(challenge = 앱이 만든 verifier 의 SHA-256)
// GET  /auth/<kakao|google>/callback          카카오·구글이 돌아오는 곳 → matcast://auth?code=… 로 앱을 연다
// POST /auth/token {code, verifier}  로그인 토큰 받기(code 는 2분·한 번)
// POST /auth/logout · GET/PATCH/DELETE /me · DELETE /me/blocks · POST /me/attendance(출석체크)
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

import { bearer, createSession, requireUser, sha256, upsertUser } from '../auth/session.js';
import { removeFiles } from '../reviews/store.js';

const STATE_MS = 10 * 60 * 1000;
const CODE_MS = 2 * 60 * 1000;
const APP_URL = 'matcast://auth';
const NICKNAME = /^[가-힣a-zA-Z0-9]{2,12}$/;
const TODAY = "(now() at time zone 'Asia/Seoul')::date"; // 출석은 한국 날짜로 센다
const RESERVED = /운영자|관리자|맛캐스트|admin|matcast/i;

const page = (href, text) => `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>맛캐스트</title>
<style>body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;background:#FFF6E6;color:#3B2114;font:16px sans-serif}a{background:#FF7A1F;color:#2B1208;font-weight:800;text-decoration:none;padding:15px 28px;border-radius:26px}</style>
<p>${text}</p><a href="${href}">맛캐스트로 돌아가기</a><script>location.replace(${JSON.stringify(href)})</script></html>`;

/** kakao·google: createKakaoLogin·createGoogleLogin 결과, 없으면 그 로그인을 쓸 수 없다 */
export default async function authRoutes(app, { query, kakao = null, google = null, photos }) {
  // 서버를 다시 켜면 진행 중이던 로그인만 처음부터 다시 하면 된다
  const key = randomBytes(32);
  const sign = (v) => createHmac('sha256', key).update(v).digest('base64url');
  const codes = new Map();
  const auth = requireUser(query);

  for (const [name, provider, label] of [['kakao', kakao, '카카오'], ['google', google, '구글']]) {
    app.get(`/auth/${name}/start`, async (req, reply) => {
      const challenge = String(req.query.challenge ?? '');
      if (!provider) return reply.code(503).send({ error: '로그인을 준비하고 있어요' });
      if (!/^[\w-]{43}$/.test(challenge)) return reply.code(400).send({ error: '잘못된 요청이에요' });
      const head = `${Date.now() + STATE_MS}.${challenge}`;
      return reply.header('cache-control', 'no-store').redirect(provider.authorizeUrl(`${head}.${sign(`${name}.${head}`)}`));
    });

    // 주소에 일회용 값이 있어 접속 기록을 남기지 않는다
    app.get(`/auth/${name}/callback`, { logLevel: 'warn' }, async (req, reply) => {
      const send = (params, text) => reply.type('text/html; charset=utf-8').header('cache-control', 'no-store').send(page(`${APP_URL}?${params}`, text));
      const [exp, challenge, sig] = String(req.query.state ?? '').split('.');
      const want = Buffer.from(sign(`${name}.${exp}.${challenge}`));
      const got = Buffer.from(sig ?? '');
      if (!provider || want.length !== got.length || !timingSafeEqual(want, got) || Number(exp) < Date.now()) return send('error=expired', '로그인 시간이 지났어요. 앱에서 다시 시도해 주세요');
      if (!req.query.code) return send('error=cancel', '로그인을 취소했어요');
      let userId;
      try {
        userId = await upsertUser(query, await provider.userId(String(req.query.code)), name);
      } catch (err) {
        req.log.error({ message: err.message }, `${label} 로그인 실패`);
        return send('error=failed', '로그인하지 못했어요. 앱에서 다시 시도해 주세요');
      }
      for (const [k, v] of codes) if (v.exp < Date.now()) codes.delete(k);
      const code = randomBytes(24).toString('base64url');
      codes.set(code, { userId, challenge, exp: Date.now() + CODE_MS });
      return send(`code=${code}`, '로그인했어요');
    });
  }

  app.post('/auth/token', async (req, reply) => {
    const code = String(req.body?.code ?? '');
    const found = codes.get(code);
    codes.delete(code);
    if (!found || found.exp < Date.now() || sha256(String(req.body?.verifier ?? '')) !== found.challenge) return reply.code(400).send({ error: '로그인 시간이 지났어요. 다시 시도해 주세요' });
    return { token: await createSession(query, found.userId), user: await me(found.userId) };
  });

  app.post('/auth/logout', async (req) => {
    await query('delete from sessions where token_hash = $1', [sha256(bearer(req))]);
    return { ok: true };
  });

  app.get('/me', { preHandler: auth }, async (req, reply) => {
    reply.header('cache-control', 'no-store');
    return me(req.user.id);
  });

  app.patch('/me', { preHandler: auth }, async (req, reply) => {
    const nickname = String(req.body?.nickname ?? '').trim();
    if (!NICKNAME.test(nickname)) return reply.code(400).send({ error: '닉네임은 한글·영문·숫자 2~12자로 적어 주세요' });
    if (RESERVED.test(nickname)) return reply.code(400).send({ error: '쓸 수 없는 닉네임이에요' });
    await query('update users set nickname = $2 where id = $1', [req.user.id, nickname]);
    return me(req.user.id);
  });

  // 탈퇴: 후기·사진·신고·포인트 대상 기록까지 함께 지워진다(on delete cascade)
  app.delete('/me', { preHandler: auth }, async (req) => {
    const files = await query('select key from review_photos where user_id = $1', [req.user.id]);
    await query('delete from users where id = $1', [req.user.id]);
    await removeFiles(photos, files.map((f) => f.key), req.log);
    if (req.user.kakao_id) await kakao?.unlink(req.user.kakao_id).catch((err) => req.log.error({ message: err.message }, '카카오 연결 끊기 실패'));
    return { ok: true };
  });

  app.delete('/me/blocks', { preHandler: auth }, async (req) => {
    await query('delete from user_blocks where user_id = $1', [req.user.id]);
    return me(req.user.id);
  });

  // 출석체크: 하루 한 번만 남고, 같은 날 다시 눌러도 그대로다. 포인트는 아직 주지 않는다(기록만)
  app.post('/me/attendance', { preHandler: auth }, async (req) => {
    await query(`insert into attendances (user_id, day) values ($1, ${TODAY}) on conflict do nothing`, [req.user.id]);
    return me(req.user.id);
  });

  async function me(id) {
    const [u] = await query(`
      select id, nickname,
             (select count(*)::int from reviews where user_id = u.id and status = 'active') as reviews,
             (select count(*)::int from reward_events where user_id = u.id and status = 'pending') as rewards,
             (select count(*)::int from user_blocks where user_id = u.id) as blocks,
             (select count(*)::int from attendances where user_id = u.id) as days,
             exists (select 1 from attendances where user_id = u.id and day = ${TODAY}) as today
        from users u where id = $1`, [id]);
    // points: 지금 가진 포인트. 지급은 리워드 서버가 생기면 여기서 이어 준다(앱은 이 값을 그대로 보여 준다)
    return { id: u.id, nickname: u.nickname, points: 0, reviewCount: u.reviews, rewardCount: u.rewards, blockCount: u.blocks, attendanceCount: u.days, attendedToday: u.today };
  }
}
