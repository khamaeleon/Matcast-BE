import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { buildApp } from '../src/app.js';
import { createTestDb } from './helpers/pgliteDb.js';

let db;
let calls;
const google = {
  findPlaceId: async (spot) => { calls.find.push(spot.name); return spot.name === '없는집' ? null : 'G1'; },
  details: async (id) => {
    calls.details.push(id);
    return {
      photos: [{ name: 'places/G1/photos/P1', width: 1200, height: 900, attributions: [{ name: '홍길동', uri: 'https://maps.google.com/u/1' }] }],
      openingHours: ['월요일: 오전 11:00~오후 10:00'],
      googleMapsUri: 'https://maps.google.com/?cid=1',
    };
  },
  photoUri: async (name, w) => { calls.photo.push([name, w]); return 'https://lh3.googleusercontent.com/p/abc'; },
};

beforeEach(async () => {
  db = await createTestDb();
  calls = { find: [], details: [], photo: [] };
  await db.exec(`
    insert into places (id, name, address, lat, lng, status) values
      (1, '목포회관곱창', '서울 중구 마장로9길 36', 37.5665, 127.023, 'active'),
      (2, '없는집', '서울 어딘가', 37.5, 127.0, 'active'),
      (3, '숨긴집', '서울', 37.5, 127.0, 'hidden');
  `);
});

const app = (g = google) => buildApp({ query: db.query, google: g });

test('구글 키가 없으면 빈 정보(오류 아님)', async () => {
  const res = await buildApp({ query: db.query }).inject('/places/1/details');
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { photos: [], openingHours: null, googleMapsUri: null });
});

test('처음엔 구글 장소를 찾아 id 를 저장하고, 사진은 서버 주소로', async () => {
  const a = app();
  const body = (await a.inject('/places/1/details')).json();
  assert.deepEqual(body.photos, [{ url: '/photos?name=places%2FG1%2Fphotos%2FP1&w=800', width: 1200, height: 900, attributions: [{ name: '홍길동', uri: 'https://maps.google.com/u/1' }] }]);
  assert.deepEqual(body.openingHours, ['월요일: 오전 11:00~오후 10:00']);
  assert.deepEqual(await db.query('select google_place_id from places where id = 1'), [{ google_place_id: 'G1' }]);
  await a.inject('/places/1/details');
  assert.deepEqual(calls.find, ['목포회관곱창']);
  assert.deepEqual(calls.details, ['G1']);
});

test('구글에서 못 찾으면 기록해 두고 다시 검색하지 않는다', async () => {
  const a = app();
  assert.deepEqual((await a.inject('/places/2/details')).json(), { photos: [], openingHours: null, googleMapsUri: null });
  await a.inject('/places/2/details');
  assert.deepEqual(calls.find, ['없는집']);
});

test('없거나 숨긴 가게는 404', async () => {
  assert.equal((await app().inject('/places/3/details')).statusCode, 404);
  assert.equal((await app().inject('/places/999/details')).statusCode, 404);
  assert.equal((await app().inject('/places/abc/details')).statusCode, 404);
});

test('GET /photos: 이름을 검사하고 키 없는 사진 주소로 보낸다', async () => {
  const a = app();
  const ok = await a.inject('/photos?name=places%2FG1%2Fphotos%2FP1&w=800');
  assert.equal(ok.statusCode, 302);
  assert.equal(ok.headers.location, 'https://lh3.googleusercontent.com/p/abc');
  assert.deepEqual(calls.photo, [['places/G1/photos/P1', 800]]);
  assert.equal((await a.inject('/photos?name=https%3A%2F%2Fevil.example&w=800')).statusCode, 400);
  const big = await a.inject('/photos?name=places%2FG1%2Fphotos%2FP1&w=99999');
  assert.equal(big.statusCode, 302);
  assert.equal(calls.photo.at(-1)[1], 1600);
});
