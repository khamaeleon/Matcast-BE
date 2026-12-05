import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildSeedSql, resolveCandidate } from '../src/import/seedSql.js';
import { createTestDb } from './helpers/pgliteDb.js';

const kdoc = (id, name, x = '127.01', y = '37.56') => ({
  id, place_name: name, address_name: '서울 중구 1', road_address_name: '서울 중구 다산로 1', x, y, phone: '',
});
const activeMatch = {
  status: 'active',
  place: { kakaoPlaceId: 'k1', name: '목포회관곱창', address: '서울 중구 다산로 1', lat: 37.56, lng: 127.01, phone: null },
  reason: '일치',
  docs: [kdoc('k1', '목포회관곱창'), kdoc('k2', '목포회관곱창 2호점')],
};
const cand = { episodeNo: 112, name: '목포회관곱창', menu: '곱창', rank: 1, sources: ['https://a.example'] };

test('override reject 가 카카오 일치를 이긴다 → hidden', () => {
  const r = resolveCandidate(cand, activeMatch, { action: 'reject', reason: '다른 가게' });
  assert.equal(r.status, 'hidden');
  assert.match(r.note, /다른 가게/);
});

test('closedNote 가 있으면 closed', () => {
  const r = resolveCandidate({ ...cand, closedNote: '2026-10 폐업' }, activeMatch);
  assert.equal(r.status, 'closed');
  assert.equal(r.note, '2026-10 폐업');
});

test('override manual 은 입력한 좌표로 active', () => {
  const r = resolveCandidate(cand, { status: 'not_found', reason: '', docs: [] }, {
    action: 'manual', address: '서울 중구 수동 1', lat: 37.1, lng: 127.2,
  });
  assert.equal(r.status, 'active');
  assert.deepEqual([r.place.address, r.place.lat, r.place.lng, r.place.kakaoPlaceId], ['서울 중구 수동 1', 37.1, 127.2, null]);
});

test('override approve 는 검색 후보 중 그 id 로 확정', () => {
  const r = resolveCandidate(cand, { status: 'needs_review', reason: '여러 곳 일치', docs: activeMatch.docs }, {
    action: 'approve', kakaoPlaceId: 'k2',
  });
  assert.equal(r.status, 'active');
  assert.equal(r.place.kakaoPlaceId, 'k2');
});

test('needs_review → hidden, not_found → closed', () => {
  assert.equal(resolveCandidate(cand, { status: 'needs_review', reason: '지역 불일치', docs: [] }).status, 'hidden');
  assert.equal(resolveCandidate(cand, { status: 'not_found', reason: '검색 결과 없음', docs: [] }).status, 'closed');
});

test('작은따옴표가 든 이름을 이스케이프한다', () => {
  const sql = buildSeedSql('ttoganjip', [], [resolveCandidate({ ...cand, name: "할매's 국수" }, activeMatch)]);
  assert.ok(sql.includes("'할매''s 국수'"));
});

const episodes = [
  { episodeNo: 110, title: '익산 편', videoId: 'v110', region: '익산', regionKeywords: ['익산'], publishedAt: '2026-10-23', isOverseas: false },
  { episodeNo: 112, title: '신당 편', videoId: 'v112', region: '신당', regionKeywords: ['중구'], publishedAt: '2026-11-06', isOverseas: false },
];

test('seed SQL 은 두 번 실행해도 같은 결과', async () => {
  const db = await createTestDb();
  const resolved = [
    resolveCandidate(cand, activeMatch),
    resolveCandidate({ ...cand, name: '확인필요집', rank: 2 }, { status: 'needs_review', reason: '여러 곳 일치', docs: [] }),
  ];
  const sql = buildSeedSql('ttoganjip', episodes, resolved);
  await db.exec(sql);
  await db.exec(sql);
  const [c] = await db.query(`select
    (select count(*)::int from episodes) e, (select count(*)::int from places) p, (select count(*)::int from appearances) a`);
  assert.deepEqual(c, { e: 2, p: 2, a: 2 });
  await db.close();
});

test('같은 카카오 가게가 두 회차에 나오면 가게 1행, 출연 2행', async () => {
  const db = await createTestDb();
  const resolved = [
    resolveCandidate({ ...cand, episodeNo: 110, rank: 3 }, activeMatch),
    resolveCandidate(cand, activeMatch),
  ];
  await db.exec(buildSeedSql('ttoganjip', episodes, resolved));
  const [c] = await db.query(`select (select count(*)::int from places) p, (select count(*)::int from appearances) a,
    (select status from places limit 1) s`);
  assert.deepEqual(c, { p: 1, a: 2, s: 'active' });
  await db.close();
});

test('다시 가져올 때 reject 한 가게는 지도에서 빠진다(이전 출연이 남지 않음)', async () => {
  const { buildApp } = await import('../src/app.js');
  const db = await createTestDb();
  await db.exec(buildSeedSql('ttoganjip', episodes, [resolveCandidate(cand, activeMatch)]));
  await db.exec(buildSeedSql('ttoganjip', episodes, [resolveCandidate(cand, activeMatch, { action: 'reject', reason: '다른 가게' })]));
  const app = buildApp({ query: db.query });
  const places = (await app.inject('/places')).json();
  assert.deepEqual(places, []);
  await app.close();
  await db.close();
});

test('후보 목록에서 지운 가게도 다시 가져오면 빠진다', async () => {
  const db = await createTestDb();
  await db.exec(buildSeedSql('ttoganjip', episodes, [resolveCandidate(cand, activeMatch)]));
  await db.exec(buildSeedSql('ttoganjip', episodes, []));
  assert.deepEqual(await db.query('select count(*)::int n from appearances'), [{ n: 0 }]);
  await db.close();
});

test('업종 분류·카카오맵 링크가 DB 에 들어간다', async () => {
  const db = await createTestDb();
  const m = { ...activeMatch, place: { ...activeMatch.place, category: '음식점 > 한식', kakaoUrl: 'https://place.map.kakao.com/k1' } };
  await db.exec(buildSeedSql('ttoganjip', episodes, [resolveCandidate(cand, m)]));
  assert.deepEqual(await db.query('select category, kakao_url from places'), [{ category: '음식점 > 한식', kakao_url: 'https://place.map.kakao.com/k1' }]);
  await db.close();
});
