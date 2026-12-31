import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';

import { buildApp } from '../src/app.js';
import { createKakaoLogin } from '../src/auth/kakao.js';
import { createSession, sha256, upsertUser } from '../src/auth/session.js';
import { parseBody, scramble } from '../src/reviews/store.js';
import { createTestDb } from './helpers/pgliteDb.js';

let db, app, admin;
const calls = [];
// 카카오 흉내: code 'kakao-<번호>' → 회원번호 <번호>
const fakeFetch = async (url, opts = {}) => {
  calls.push({ url: String(url), body: String(opts.body ?? ''), auth: opts.headers?.authorization });
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
  if (url.endsWith('/oauth/token')) {
    const code = new URLSearchParams(opts.body).get('code');
    return code.startsWith('kakao-') ? json({ access_token: code.slice(6) }) : json({ error: 'invalid_grant', error_code: 'KOE320' }, 400);
  }
  if (url.endsWith('/v2/user/me')) return json({ id: Number(opts.headers.authorization.slice(7)) });
  return json({ id: 1 });
};
const TEXT = '국물이 진하고 줄이 길어요';

before(async () => {
  db = await createTestDb();
  await db.exec(`insert into places (id, name, lat, lng, status) values (1, '가', 37.5, 127, 'active'), (2, '나', 37.5, 127, 'active'), (3, '숨김', 37.5, 127, 'hidden')`);
  const kakaoLogin = createKakaoLogin({ restKey: 'rest', clientSecret: 'sec', adminKey: 'adm', redirectUri: 'https://x.test/auth/kakao/callback', fetch: fakeFetch });
  app = buildApp({ query: db.query, kakaoLogin, admin: { password: 'pw' } });
  admin = (await app.inject({ method: 'POST', url: '/admin/api/login', payload: { password: 'pw' } })).json().token;
});
beforeEach(() => db.exec('delete from users'));
after(async () => { await app.close(); await db.close(); });

const call = (method, url, token, payload) => app.inject({ method, url, payload, headers: token ? { authorization: `Bearer ${token}` } : {} });
const login = async (kakaoId) => createSession(db.query, await upsertUser(db.query, String(kakaoId)));
const past = () => db.exec("update reviews set created_at = created_at - interval '1 minute'"); // 30초 제한을 지나게
const write = async (token, place = 1, body = TEXT) => { const r = await call('POST', `/places/${place}/reviews`, token, { body }); await past(); return r; };
const rewards = () => db.query('select place_id, status from reward_events order by place_id');

async function kakaoFlow({ kakaoCode = 'kakao-77', verifier = 'v'.repeat(43), tokenVerifier = verifier } = {}) {
  const start = await app.inject(`/auth/kakao/start?challenge=${sha256(verifier)}`);
  const state = new URL(start.headers.location).searchParams.get('state');
  const back = await app.inject(`/auth/kakao/callback?${new URLSearchParams({ state, ...(kakaoCode ? { code: kakaoCode } : { error: 'access_denied' }) })}`);
  const params = new URLSearchParams(/href="matcast:\/\/auth\?([^"]*)"/.exec(back.body)[1]);
  const token = () => call('POST', '/auth/token', null, { code: params.get('code'), verifier: tokenVerifier });
  return { start, params, token };
}

test('카카오 로그인: 시작 → 돌아옴 → 토큰, 같은 사람은 같은 회원', async () => {
  const a = await kakaoFlow();
  const to = new URL(a.start.headers.location);
  assert.equal(to.origin + to.pathname, 'https://kauth.kakao.com/oauth/authorize');
  assert.equal(to.searchParams.get('client_id'), 'rest');
  assert.equal(to.searchParams.get('redirect_uri'), 'https://x.test/auth/kakao/callback');
  assert.equal(to.searchParams.has('scope'), false);
  const first = await a.token();
  assert.equal(first.statusCode, 200);
  assert.match(first.json().user.nickname, /^맛손님\d{5}$/);
  assert.ok(calls.some((c) => c.body.includes('client_secret=sec')));
  assert.equal((await a.token()).statusCode, 400); // code 는 한 번만
  const second = (await (await kakaoFlow()).token()).json();
  assert.equal(second.user.id, first.json().user.id);
  assert.equal((await call('GET', '/me', second.token)).json().nickname, second.user.nickname);
  // 토큰 원문은 DB 에 없다
  assert.equal((await db.query('select 1 from sessions where token_hash = $1', [second.token])).length, 0);
});

test('카카오 로그인: verifier 가 다르거나 state 를 고쳤거나 취소·실패하면 토큰이 없다', async () => {
  assert.equal((await (await kakaoFlow({ tokenVerifier: 'x'.repeat(43) })).token()).statusCode, 400);
  assert.equal((await kakaoFlow({ kakaoCode: null })).params.get('error'), 'cancel');
  assert.equal((await kakaoFlow({ kakaoCode: 'bad' })).params.get('error'), 'failed');
  const forged = await app.inject(`/auth/kakao/callback?code=kakao-1&state=${Date.now() + 1e6}.${'a'.repeat(43)}.zzz`);
  assert.match(forged.body, /error=expired/);
  assert.equal((await app.inject('/auth/kakao/start?challenge=abc')).statusCode, 400);
  assert.equal((await db.query('select 1 from users')).length, 1); // verifier 가 다른 첫 번째만 카카오 확인까지 갔다
});

test('로그인 전: 개수와 뜻 없는 글자 2개만, 실제 글·닉네임은 나가지 않는다', async () => {
  const t = await login(1);
  for (const s of ['하나', '둘둘', '셋셋']) assert.equal((await write(t, 1, `${s} ${TEXT}`)).statusCode, 201);
  const { nickname } = (await call('GET', '/me', t)).json();
  const res = await call('GET', '/places/1/reviews');
  const out = res.json();
  assert.deepEqual({ ...out, previews: out.previews.length }, { locked: true, loginReady: true, count: 3, previews: 2 });
  assert.equal(out.previews[0].length, `셋셋 ${TEXT}`.length);
  for (const word of ['국물', '진하고', '셋셋', nickname]) assert.ok(!res.body.includes(word));
  assert.equal(res.headers['cache-control'], 'private, no-store');
  assert.equal((await call('POST', '/places/1/reviews', null, { body: TEXT })).statusCode, 401);
  assert.equal((await call('GET', '/places/1/reviews', '틀린토큰'.replace(/./g, 'x'))).statusCode, 401);
});

test('로그인하면 보이고, 내 글만 고치고 지운다', async () => {
  const [a, b] = [await login(1), await login(2)];
  const { id } = (await write(a)).json();
  const seen = (await call('GET', '/places/1/reviews', b)).json();
  assert.equal(seen.locked, false);
  assert.deepEqual([seen.reviews[0].body, seen.reviews[0].mine, seen.next], [TEXT, false, null]);
  assert.equal((await call('PATCH', `/reviews/${id}`, b, { body: '남의 글을 고치려고 해요' })).statusCode, 404);
  assert.equal((await call('DELETE', `/reviews/${id}`, b)).statusCode, 404);
  const edited = (await call('PATCH', `/reviews/${id}`, a, { body: '다시 가 보니 더 맛있었어요' })).json();
  assert.deepEqual([edited.body, edited.edited, edited.mine], ['다시 가 보니 더 맛있었어요', true, true]);
  assert.equal((await call('DELETE', `/reviews/${id}`, a)).statusCode, 200);
  assert.equal((await call('GET', '/places/1/reviews', a)).json().count, 0);
});

test('GET /config 의 login: 카카오 설정이 있을 때만 true', async () => {
  assert.equal((await app.inject('/config')).json().login, true);
  const off = buildApp({ query: db.query });
  assert.equal((await off.inject('/config')).json().login, false);
  await off.close();
});

test('20개씩 이어 받는다', async () => {
  const t = await login(1);
  await db.query(`insert into reviews (place_id, user_id, body) select 1, (select id from users), '후기 번호 ' || g from generate_series(1, 25) g`);
  const p1 = (await call('GET', '/places/1/reviews', t)).json();
  const p2 = (await call('GET', `/places/1/reviews?before=${p1.next}`, t)).json();
  assert.deepEqual([p1.count, p1.reviews.length, p2.reviews.length, p2.next], [25, 20, 5, null]);
  assert.equal(p2.reviews[4].body, '후기 번호 1');
});

test('포인트 대상: 가게마다 한 번, 지우거나 숨기면 빠지고 지급한 것은 그대로', async () => {
  const t = await login(1);
  const one = (await write(t)).json();
  const two = (await write(t)).json();
  await write(t, 2);
  assert.deepEqual(await rewards(), [{ place_id: 1, status: 'pending' }, { place_id: 2, status: 'pending' }]);
  const me = (await call('GET', '/me', t)).json();
  assert.deepEqual([me.points, me.rewardCount], [0, 2]); // 아직 지급하지 않는다
  await call('DELETE', `/reviews/${one.id}`, t);
  assert.equal((await rewards())[0].status, 'pending'); // 같은 가게에 다른 후기가 남아 있다
  await call('PATCH', `/admin/api/reviews/${two.id}`, admin, { status: 'hidden' });
  assert.equal((await rewards())[0].status, 'cancelled');
  await call('PATCH', `/admin/api/reviews/${two.id}`, admin, { status: 'active' });
  assert.equal((await rewards())[0].status, 'pending');
  await db.exec("update reward_events set status = 'paid' where place_id = 1");
  await call('DELETE', `/reviews/${two.id}`, t);
  await write(t);
  assert.equal((await rewards())[0].status, 'paid');
});

test('짧은 글·긴 글·없는 가게·도배는 막는다', async () => {
  const t = await login(1);
  assert.equal((await write(t, 1, '짧아요')).statusCode, 400);
  assert.equal((await write(t, 1, '가'.repeat(501))).statusCode, 400);
  assert.equal((await write(t, 3)).statusCode, 404);
  assert.equal((await write(t, 999)).statusCode, 404);
  assert.equal((await call('POST', '/places/1/reviews', t, { body: TEXT })).statusCode, 201);
  assert.equal((await call('POST', '/places/2/reviews', t, { body: TEXT })).statusCode, 429);
  await past();
  await db.query(`insert into reviews (place_id, user_id, body, created_at) select 1, (select id from users), 'x', now() - interval '1 hour' from generate_series(1, 19)`);
  const full = await call('POST', '/places/2/reviews', t, { body: TEXT });
  assert.equal(full.statusCode, 429);
  assert.match(full.json().error, /하루에 20개/);
});

test('신고는 어드민에 모이고, 차단하면 그 사람 글이 안 보인다', async () => {
  const [a, b] = [await login(1), await login(2)];
  const { id } = (await write(a)).json();
  assert.equal((await call('POST', `/reviews/${id}/report`, b, { reason: '아무거나' })).statusCode, 400);
  assert.equal((await call('POST', `/reviews/${id}/report`, a, { reason: 'spam' })).statusCode, 404); // 내 글은 신고 못 한다
  for (let i = 0; i < 2; i++) assert.equal((await call('POST', `/reviews/${id}/report`, b, { reason: 'spam' })).statusCode, 200);
  const list = async (filter) => (await call('GET', `/admin/api/reviews?filter=${filter}`, admin)).json();
  assert.deepEqual((await list('reported')).items[0].reasons, ['spam']);
  assert.equal((await call('GET', '/admin/api/reviews')).statusCode, 401);
  await call('PATCH', `/admin/api/reviews/${id}`, admin, { status: 'active' });
  assert.equal((await list('reported')).total, 0);
  await call('POST', `/reviews/${id}/block`, b);
  assert.deepEqual([(await call('GET', '/places/1/reviews', b)).json().count, (await call('GET', '/me', b)).json().blockCount], [0, 1]);
  await call('DELETE', '/me/blocks', b);
  assert.equal((await call('GET', '/places/1/reviews', b)).json().count, 1);
  await call('PATCH', `/admin/api/reviews/${id}`, admin, { status: 'hidden' });
  assert.equal((await list('hidden')).total, 1);
  assert.equal((await call('GET', '/places/1/reviews', a)).json().count, 0);
});

test('닉네임 바꾸기, 로그아웃, 탈퇴하면 모두 지워지고 카카오 연결도 끊는다', async () => {
  const t = await login(9);
  assert.equal((await call('PATCH', '/me', t, { nickname: '국밥러버' })).json().nickname, '국밥러버');
  for (const nickname of ['가', '맛캐스트운영자', '<b>굵게</b>']) assert.equal((await call('PATCH', '/me', t, { nickname })).statusCode, 400);
  const other = await login(9);
  await call('POST', '/auth/logout', other);
  assert.equal((await call('GET', '/me', other)).statusCode, 401);
  await write(t);
  assert.equal((await call('DELETE', '/me', t)).statusCode, 200);
  assert.equal((await call('GET', '/me', t)).statusCode, 401);
  for (const table of ['users', 'reviews', 'reward_events', 'sessions']) assert.equal((await db.query(`select 1 from ${table}`)).length, 0);
  assert.ok(calls.some((c) => c.url.endsWith('/v1/user/unlink') && c.auth === 'KakaoAK adm' && c.body.includes('target_id=9')));
});

test('출석체크: 하루 한 번만 세고, 날이 바뀌면 다시 할 수 있고, 탈퇴하면 지워진다', async () => {
  assert.equal((await call('POST', '/me/attendance')).statusCode, 401);
  const [a, b] = [await login(1), await login(2)];
  const seen = (r) => [r.json().attendanceCount, r.json().attendedToday];
  assert.deepEqual(seen(await call('GET', '/me', a)), [0, false]);
  // 동시에 두 번 눌러도 하루에 하나
  const twice = await Promise.all([call('POST', '/me/attendance', a), call('POST', '/me/attendance', a)]);
  assert.deepEqual(twice.map((r) => r.statusCode), [200, 200]);
  assert.deepEqual(seen(await call('GET', '/me', a)), [1, true]);
  assert.deepEqual(seen(await call('GET', '/me', b)), [0, false]);
  const [row] = await db.query("select status, day = (now() at time zone 'Asia/Seoul')::date as kst from attendances");
  assert.deepEqual(row, { status: 'pending', kst: true });
  await db.exec('update attendances set day = day - 1');
  assert.deepEqual(seen(await call('GET', '/me', a)), [1, false]);
  assert.deepEqual(seen(await call('POST', '/me/attendance', a)), [2, true]);
  assert.equal((await call('GET', '/me', a)).json().points, 0);
  await call('DELETE', '/me', a);
  assert.equal((await db.query('select 1 from attendances')).length, 0);
});

test('끝난 토큰은 쓸 수 없고, 카카오 설정이 없으면 로그인만 막힌다', async () => {
  const t = await login(1);
  await db.exec("update sessions set expires_at = now() - interval '1 second'");
  assert.equal((await call('GET', '/me', t)).statusCode, 401);
  const plain = buildApp({ query: db.query });
  assert.equal((await plain.inject(`/auth/kakao/start?challenge=${'a'.repeat(43)}`)).statusCode, 503);
  assert.deepEqual((await plain.inject('/places/1/reviews')).json(), { locked: true, loginReady: false, count: 0, previews: [] });
  await plain.close();
});

test('글 정리와 가림', () => {
  assert.equal(parseBody('  맛있어요\n\n\n\n또 갈게요 꼭  ').body, '맛있어요\n\n또 갈게요 꼭');
  const s = scramble('국물 맛집\n최고');
  assert.match(s, /^[가-힣]{2} [가-힣]{2} [가-힣]{2}$/);
  assert.equal(scramble('가'.repeat(300)).length, 60);
});
