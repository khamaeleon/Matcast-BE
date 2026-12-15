import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { buildApp } from '../src/app.js';
import { buildSeedSql } from '../src/import/seedSql.js';
import { createTestDb } from './helpers/pgliteDb.js';

const PASSWORD = 'correct horse';
const KAKAO_DOC = {
  id: '15366522', place_name: '목포회관', address_name: '서울 중구 신당동 1', road_address_name: '서울 중구 다산로 12',
  x: '127.0153', y: '37.5612', phone: '02-111-2222', category_name: '음식점 > 한식 > 육류,고기 > 곱창,막창', place_url: 'http://place.map.kakao.com/15366522',
};

let db;
let app;
let token;
const searched = [];

before(async () => {
  db = await createTestDb();
  app = buildApp({
    query: db.query,
    admin: {
      password: PASSWORD,
      kakaoJsKey: 'js-key',
      searchKakao: async (q) => {
        searched.push(q);
        return [KAKAO_DOC];
      },
    },
  });
  const res = await app.inject({ method: 'POST', url: '/admin/api/login', payload: { password: PASSWORD } });
  token = res.json().token;
});
after(async () => {
  await app.close();
  await db.close();
});

const auth = () => ({ authorization: `Bearer ${token}` });
const api = (method, url, payload) => app.inject({ method, url: `/admin/api${url}`, headers: auth(), payload });

test('어드민 페이지(HTML)는 누구나 열 수 있다 — 데이터는 로그인 뒤 API 로', async () => {
  const res = await app.inject({ method: 'GET', url: '/admin' });
  assert.equal(res.statusCode, 200);
  assert.match(res.headers['content-type'], /text\/html/);
  assert.match(res.body, /맛캐스트 어드민/);
  // 통합 어드민 허브에서만 iframe 으로 띄울 수 있다
  assert.equal(res.headers['content-security-policy'], "frame-ancestors 'self' https://admin.adpilot.co.kr");
});

test('어드민 로고 이미지는 로그인 없이 PNG로 제공한다', async () => {
  const res = await app.inject({ method: 'GET', url: '/admin/logo.png' });
  assert.equal(res.statusCode, 200);
  assert.match(res.headers['content-type'], /image\/png/);
  assert.equal(res.rawPayload.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
});

test('비밀번호가 틀리면 로그인 거부, 토큰 없이 API 를 부르면 401', async () => {
  const bad = await app.inject({ method: 'POST', url: '/admin/api/login', payload: { password: 'nope' } });
  assert.equal(bad.statusCode, 401);
  const noToken = await app.inject({ method: 'GET', url: '/admin/api/programs' });
  assert.equal(noToken.statusCode, 401);
  const forged = await app.inject({ method: 'GET', url: '/admin/api/programs', headers: { authorization: 'Bearer 9999999999999.abc' } });
  assert.equal(forged.statusCode, 401);
});

test('어드민 비밀번호를 설정하지 않으면 로그인 자체가 막힌다', async () => {
  const off = buildApp({ query: db.query, admin: { password: '' } });
  const res = await off.inject({ method: 'POST', url: '/admin/api/login', payload: { password: '' } });
  assert.equal(res.statusCode, 503);
  await off.close();
});

test('로그인하면 지도용 카카오 JS 키와 프로그램 목록을 준다', async () => {
  const cfg = await api('GET', '/config');
  assert.equal(cfg.json().kakaoJsKey, 'js-key');
  assert.equal(cfg.json().webAppUrl, 'https://matcast.adpilot.co.kr'); // 오른쪽 휴대폰 미리보기
  const programs = (await api('GET', '/programs')).json();
  assert.ok(programs.some((p) => p.id === 'ttoganjip' && p.name === '또간집'));
});

test('가게 이름으로 카카오 검색 — 이미 등록된 가게면 표시', async () => {
  const res = await api('GET', `/search?q=${encodeURIComponent('목포회관')}`);
  assert.equal(res.statusCode, 200);
  const [hit] = res.json();
  assert.equal(hit.kakaoPlaceId, '15366522');
  assert.equal(hit.address, '서울 중구 다산로 12');
  assert.equal(hit.lat, 37.5612);
  assert.equal(hit.registeredId, null);
  assert.deepEqual(searched, ['목포회관']);
});

let placeId;
test('검색한 가게를 출연 정보와 함께 등록 — 없는 회차는 새로 만든다', async () => {
  const res = await api('POST', '/places', {
    place: { kakaoPlaceId: '15366522', name: '목포회관', address: '서울 중구 다산로 12', lat: 37.5612, lng: 127.0153, phone: '02-111-2222', category: '곱창', kakaoUrl: 'https://place.map.kakao.com/15366522' },
    appearances: [{ programId: 'ttoganjip', episodeNo: 200, region: '신당', rank: 1, menu: '곱창전골' }],
  });
  assert.equal(res.statusCode, 201, res.body);
  placeId = res.json().id;
  const ep = await db.query("select title, region, video_id from episodes where program_id = 'ttoganjip' and episode_no = 200");
  assert.deepEqual(ep, [{ title: '또간집 200회', region: '신당', video_id: null }]);
  const pub = (await app.inject({ method: 'GET', url: '/places' })).json();
  const p = pub.find((x) => x.id === placeId);
  assert.equal(p.status ?? 'active', 'active');
  assert.equal(p.appearances[0].rank, 1);

  const again = (await api('GET', `/search?q=${encodeURIComponent('목포회관')}`)).json();
  assert.equal(again[0].registeredId, placeId);
});

test('같은 카카오 가게를 또 등록하면 새로 만들지 않고 출연만 더한다', async () => {
  const res = await api('POST', '/places', {
    place: { kakaoPlaceId: '15366522', name: '목포회관', address: '서울 중구 다산로 12', lat: 37.5612, lng: 127.0153 },
    appearances: [{ programId: 'baekban', episodeNo: 7, region: '서울 중구', menu: '곱창' }],
  });
  assert.equal(res.statusCode, 201);
  assert.equal(res.json().id, placeId);
  const n = await db.query('select count(*)::int as n from appearances where place_id = $1', [placeId]);
  assert.equal(n[0].n, 2);
});

test('등록할 때 프로그램·회차가 없거나 위치가 없으면 400', async () => {
  const noPos = await api('POST', '/places', { place: { name: 'x' }, appearances: [{ programId: 'ttoganjip', episodeNo: 1 }] });
  assert.equal(noPos.statusCode, 400);
  const noApp = await api('POST', '/places', { place: { name: 'x', lat: 37, lng: 127 }, appearances: [] });
  assert.equal(noApp.statusCode, 400);
  const badProgram = await api('POST', '/places', { place: { name: 'x', lat: 37, lng: 127 }, appearances: [{ programId: 'nope', episodeNo: 1 }] });
  assert.equal(badProgram.statusCode, 400);
});

test('가게 목록: 프로그램별로 보고, 숨김·폐업도 보인다(상태로 거르기)', async () => {
  await db.exec(`insert into places (name, lat, lng, status) values ('숨긴집', 37.5, 127.0, 'hidden');
    insert into appearances (place_id, episode_id) select currval('places_id_seq'), id from episodes where program_id = 'ttoganjip' and episode_no = 200;`);
  const all = (await api('GET', '/places?program=ttoganjip')).json();
  assert.deepEqual(all.items.map((p) => p.name).sort(), ['목포회관', '숨긴집']);
  assert.equal(all.total, 2);
  const hidden = (await api('GET', '/places?program=ttoganjip&status=hidden')).json();
  assert.deepEqual(hidden.items.map((p) => p.name), ['숨긴집']);
  const bb = (await api('GET', '/places?program=baekban')).json();
  assert.deepEqual(bb.items.map((p) => p.name), ['목포회관']);
  const q = (await api('GET', `/places?q=${encodeURIComponent('숨긴')}`)).json();
  assert.deepEqual(q.items.map((p) => p.name), ['숨긴집']);
  const counts = (await api('GET', '/programs')).json();
  assert.equal(counts.find((p) => p.id === 'ttoganjip').placeCount, 2);
});

test('가게 수정: 이름·상태·메모를 바꾸고 출연 목록을 통째로 바꾼다', async () => {
  const res = await api('PATCH', `/places/${placeId}`, {
    place: { name: '목포회관 곱창', status: 'hidden', note: '이전 확인 필요' },
    appearances: [{ programId: 'ttoganjip', episodeNo: 200, rank: null, menu: '모둠곱창' }],
  });
  assert.equal(res.statusCode, 200, res.body);
  const [p] = await db.query('select name, status, note, admin_edited from places where id = $1', [placeId]);
  assert.deepEqual(p, { name: '목포회관 곱창', status: 'hidden', note: '이전 확인 필요', admin_edited: true });
  const apps = await db.query('select e.program_id, a.menu, a.rank, a.source from appearances a join episodes e on e.id = a.episode_id where a.place_id = $1', [placeId]);
  assert.deepEqual(apps, [{ program_id: 'ttoganjip', menu: '모둠곱창', rank: null, source: 'admin' }]);
  const detail = (await api('GET', `/places/${placeId}`)).json();
  assert.equal(detail.appearances[0].episodeNo, 200);
});

test('없는 가게를 고치면 404, 잘못된 상태값은 400', async () => {
  assert.equal((await api('PATCH', '/places/999999', { place: { name: 'x' } })).statusCode, 404);
  assert.equal((await api('PATCH', `/places/${placeId}`, { place: { status: 'deleted' } })).statusCode, 400);
});

test('수집 스크립트로 다시 가져와도 어드민이 넣은 출연·수정한 가게는 그대로 둔다', async () => {
  const sql = buildSeedSql('ttoganjip',
    [{ episodeNo: 200, title: '또간집 200회', videoId: null, region: '신당', publishedAt: null, isOverseas: false }],
    [{ episodeNo: 200, name: '목포회관(가져오기)', status: 'active', rank: 2, menu: '가져온 메뉴', sources: [],
      place: { kakaoPlaceId: '15366522', address: '바뀐 주소', lat: 37.5, lng: 127.0 } }]);
  await db.exec(sql);
  const [p] = await db.query('select name, status from places where id = $1', [placeId]);
  assert.deepEqual(p, { name: '목포회관 곱창', status: 'hidden' });
  const apps = await db.query('select a.menu, a.source from appearances a where a.place_id = $1', [placeId]);
  assert.deepEqual(apps, [{ menu: '모둠곱창', source: 'admin' }]);
});
