import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { gunzipSync } from 'node:zlib';

import { buildApp } from '../src/app.js';
import { PLACES_SQL } from '../src/routes/public.js';
import { createTestDb } from './helpers/pgliteDb.js';

let db;
let app;

before(async () => {
  db = await createTestDb();
  await db.exec(`
    insert into programs (id, name, short_name, color, sort_order) values
      ('test2', '테스트방송', '테스트', '#3366FF', 2),
      ('off', '꺼진방송', '꺼짐', '#999999', 3);
    update programs set is_active = false where id = 'off';
    insert into episodes (id, program_id, episode_no, title, video_id, region) values
      (1, 'ttoganjip', 112, '신당 편', 'vid112', '신당'),
      (2, 'ttoganjip', 113, '군산 편', 'vid113', '군산'),
      (3, 'test2', 5, '테스트 5화', 'vidT5', '신당'),
      (4, 'off', 1, '꺼진 1화', 'vidOff', '서울');
    insert into places (id, name, address, lat, lng, phone, kakao_place_id, status) values
      (10, '목포회관곱창', '서울 중구 다산로 1', 37.56, 127.01, '02-000-0000', 'k10', 'active'),
      (11, '숨긴집', null, 37.5, 127.0, null, null, 'hidden'),
      (12, '폐업집', null, 37.5, 127.0, null, null, 'closed'),
      (13, '두번나온집', '전북 군산시 1', 35.98, 126.71, null, 'k13', 'active'),
      (14, '꺼진프로그램만', '서울 1', 37.5, 127.0, null, 'k14', 'active');
    insert into appearances (place_id, episode_id, rank, menu) values
      (10, 1, 1, '곱창'), (10, 3, 2, '곱창전골'),
      (11, 1, 2, null), (12, 1, 3, null),
      (13, 1, 3, '칼국수'), (13, 2, 1, '짬뽕'),
      (14, 4, 1, null);
  `);
  app = buildApp({ query: db.query });
  await app.ready();
});
after(async () => {
  await app.close();
  await db.close();
});

test('GET /health', async () => {
  const res = await app.inject('/health');
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { ok: true });
});

test('공개 API 는 앱 웹 버전(다른 도메인)에서 부를 수 있고, 어드민·APK 는 아니다', async () => {
  for (const url of ['/places', '/programs', '/health']) {
    assert.equal((await app.inject(url)).headers['access-control-allow-origin'], '*', url);
  }
  for (const url of ['/admin', '/admin/api/config', '/download/info']) {
    assert.equal((await app.inject(url)).headers['access-control-allow-origin'], undefined, url);
  }
});

test('GET /places 는 active 가게만, 정해진 필드로 내려준다', async () => {
  const res = await app.inject('/places');
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['cache-control'], 'public, max-age=300');
  const places = res.json();
  assert.deepEqual(places.map((p) => p.name).sort(), ['두번나온집', '목포회관곱창']);
  const p = places.find((x) => x.name === '목포회관곱창');
  assert.deepEqual(Object.keys(p).sort(), [
    'address', 'appearances', 'category', 'foodPhoto', 'id', 'kakaoPlaceId', 'kakaoUrl', 'lat', 'lng', 'name', 'phone', 'programs',
  ]);
  assert.deepEqual(Object.keys(p.appearances[0]).sort(), [
    'episodeNo', 'episodeTitle', 'menu', 'programId', 'programName', 'rank', 'region', 'videoId',
  ]);
});

test('여러 프로그램에 나온 가게는 뱃지가 프로그램 순서대로 하나씩', async () => {
  const p = (await app.inject('/places')).json().find((x) => x.name === '목포회관곱창');
  assert.deepEqual(p.programs, [
    { id: 'ttoganjip', shortName: '또간집', color: '#FF6B3D' },
    { id: 'test2', shortName: '테스트', color: '#3366FF' },
  ]);
  assert.deepEqual(p.appearances.map((a) => [a.programId, a.episodeNo]), [['ttoganjip', 112], ['test2', 5]]);
});

test('같은 프로그램에 두 번 나온 가게는 뱃지 1개, 출연 2개(최근 회차 먼저)', async () => {
  const p = (await app.inject('/places')).json().find((x) => x.name === '두번나온집');
  assert.equal(p.programs.length, 1);
  assert.deepEqual(p.appearances.map((a) => a.episodeNo), [113, 112]);
});

test('꺼진 프로그램 출연만 있는 가게는 빠진다', async () => {
  const names = (await app.inject('/places')).json().map((p) => p.name);
  assert.ok(!names.includes('꺼진프로그램만'));
});

test('GET /programs 는 활성 프로그램만', async () => {
  const res = await app.inject('/programs');
  assert.deepEqual(res.json(), [
    { id: 'my_picks', name: '추천 맛집' }, // seed.sql (sort_order 0)
    { id: 'ttoganjip', name: '또간집' },
    { id: 'tasty_guys', name: '맛있는 녀석들' }, // seed.sql
    { id: 'test2', name: '테스트방송' },
    { id: 'baekban', name: '식객 허영만의 백반기행' }, // seed.sql (sort_order 3~6)
    { id: 'life_master', name: '생활의 달인' },
    { id: 'three_kings', name: '백종원의 3대천왕' },
    { id: 'wednesday_food', name: '수요미식회' },
    { id: 'meogeultende', name: '성시경의 먹을텐데' }, // seed.sql 유튜브 채널 (sort_order 7~16)
    { id: 'yummy', name: '맛있겠다 Yummy' },
    { id: 'hoesarang', name: '회사랑' },
    { id: 'hoontae', name: '섬마을훈태' },
    { id: 'jeongyukwang', name: '정육왕' },
    { id: 'chureupkyeon', name: '츄릅켠' },
    { id: 'kimsawon', name: '김사원 세끼' },
    { id: 'tteokbokqueen', name: '떡볶퀸' },
    { id: 'dudley', name: '더들리' },
    { id: 'bimiliya', name: '비밀이야' },
  ]);
});

test('GET /places 는 받을 수 있는 쪽에 gzip 으로 줄여 보내고 내용은 같다', async () => {
  const plain = await app.inject('/places');
  const zipped = await app.inject({ url: '/places', headers: { 'accept-encoding': 'gzip, deflate, br' } });
  assert.equal(plain.headers['content-encoding'], undefined);
  assert.equal(zipped.headers['content-encoding'], 'gzip');
  assert.match(zipped.headers['content-type'], /application\/json/);
  assert.equal(zipped.headers['access-control-allow-origin'], '*');
  assert.deepEqual(JSON.parse(gunzipSync(zipped.rawPayload)), plain.json());
  assert.ok(plain.json().length > 0);
});

test('가게 목록 조회는 가게마다 출연 기록을 다시 훑지 않는다(운영에서 6초 넘게 걸렸다)', async () => {
  const plan = (await db.query(`explain ${PLACES_SQL}`)).map((r) => r['QUERY PLAN']).join('\n');
  assert.doesNotMatch(plan, /SubPlan/);
});

test('GET /privacy — 로그인 없이 열리고, 정하지 않은 빈칸이 없고, 다루는 정보와 문의처가 있다', async () => {
  const res = await app.inject('/privacy');
  assert.equal(res.statusCode, 200);
  assert.match(res.headers['content-type'], /text\/html/);
  assert.doesNotMatch(res.body, /<mark/);
  for (const word of ['카카오 회원번호', '구글 계정 번호', '광고 ID', '회원 탈퇴', '만 14세', 'mailto:']) assert.ok(res.body.includes(word), word);
});
