import assert from 'node:assert/strict';
import { test } from 'node:test';

import { matchPlace, normalizeName } from '../src/kakao/match.js';
import { searchKakao } from '../src/kakao/search.js';

// 카카오 로컬 키워드 검색 응답 documents[] 모양 (손으로 만든 픽스처)
const doc = (id, place_name, address, x = '127.0158', y = '37.5651') => ({
  id, place_name, address_name: address, road_address_name: `${address} 도로명`, x, y,
  phone: '02-111-2222', category_name: '음식점 > 한식',
});
const candidate = { name: '목포회관곱창', region: '신당', regionKeywords: ['중구', '신당'] };

test('띄어쓰기·지점명이 달라도 같은 이름으로 본다', () => {
  assert.equal(normalizeName('목포회관 곱창 신당점'), normalizeName('목포회관곱창'));
  assert.equal(normalizeName('Café 하루!'), normalizeName('cafe하루'.replace('cafe', 'café')));
});

test('이름·지역이 맞는 곳이 하나면 active, 좌표는 y/x', () => {
  const r = matchPlace(candidate, [doc('1', '목포회관 곱창', '서울 중구 신당동 1'), doc('2', '다른집', '서울 중구 2')]);
  assert.equal(r.status, 'active');
  assert.deepEqual(r.place, {
    kakaoPlaceId: '1', name: '목포회관 곱창', address: '서울 중구 신당동 1 도로명',
    lat: 37.5651, lng: 127.0158, phone: '02-111-2222', category: '음식점 > 한식', kakaoUrl: null,
  });
});

test('카카오 이름이 지점명까지 붙어 있어도 일치', () => {
  const r = matchPlace(candidate, [doc('1', '목포회관곱창 신당점', '서울 중구 신당동 1')]);
  assert.equal(r.status, 'active');
});

test('지역이 맞는 곳이 여러 개면 needs_review', () => {
  const r = matchPlace(candidate, [
    doc('1', '목포회관곱창 신당점', '서울 중구 신당동 1'),
    doc('2', '목포회관곱창 2호점', '서울 중구 신당동 9'),
  ]);
  assert.equal(r.status, 'needs_review');
  assert.equal(r.reason, '여러 곳 일치');
});

test('여러 곳 중 이름이 정확히 같은 곳이 하나면 그곳으로 확정', () => {
  const r = matchPlace(candidate, [
    doc('1', '목포회관곱창', '서울 중구 신당동 1'),
    doc('2', '목포회관곱창 2호점', '서울 중구 신당동 9'),
  ]);
  assert.equal(r.status, 'active');
  assert.equal(r.place.kakaoPlaceId, '1');
});

test('이름은 맞는데 지역이 다르면 needs_review', () => {
  const r = matchPlace(candidate, [doc('1', '목포회관곱창', '부산 해운대구 1')]);
  assert.equal(r.status, 'needs_review');
  assert.equal(r.reason, '지역 불일치');
});

test('결과가 없으면 not_found', () => {
  assert.equal(matchPlace(candidate, []).status, 'not_found');
  assert.equal(matchPlace(candidate, [doc('1', '전혀다른집', '서울 중구 1')]).status, 'not_found');
});

test('결과에 검색 후보(docs)를 같이 돌려준다', () => {
  const docs = [doc('1', '목포회관곱창', '부산 해운대구 1')];
  assert.deepEqual(matchPlace(candidate, docs).docs, docs);
});

test('searchKakao: 주소·인증 헤더를 맞게 보낸다', async () => {
  let seen;
  const fetchImpl = async (url, opts) => {
    seen = { url: String(url), auth: opts.headers.Authorization };
    return { ok: true, status: 200, json: async () => ({ documents: [doc('1', 'A', '서울')] }) };
  };
  const docs = await searchKakao('목포회관곱창 신당', { key: 'KEY', fetchImpl });
  assert.equal(
    seen.url,
    'https://dapi.kakao.com/v2/local/search/keyword.json?query=%EB%AA%A9%ED%8F%AC%ED%9A%8C%EA%B4%80%EA%B3%B1%EC%B0%BD+%EC%8B%A0%EB%8B%B9&size=15',
  );
  assert.equal(seen.auth, 'KakaoAK KEY');
  assert.equal(docs.length, 1);
});

test('searchKakao: 200 이 아니면 오류', async () => {
  const fetchImpl = async () => ({ ok: false, status: 401, json: async () => ({}) });
  await assert.rejects(searchKakao('x', { key: 'K', fetchImpl }), /401/);
});

test('반점·정육점처럼 업종 이름인 마지막 단어는 지우지 않는다', () => {
  assert.equal(normalizeName('신흥 반점'), '신흥반점');
  assert.equal(normalizeName('한우 정육점'), '한우정육점');
  const r = matchPlace({ name: '신흥 반점', region: '군산', regionKeywords: ['군산'] }, [doc('1', '신흥시장 순대', '전북 군산시 1')]);
  assert.equal(r.status, 'not_found');
});

test('이름 앞부분만 같은 다른 가게(할매국수 ↔ 할매국수집)는 needs_review', () => {
  const r = matchPlace({ name: '할매국수', region: '신당', regionKeywords: ['중구'] }, [doc('1', '할매국수집', '서울 중구 1')]);
  assert.equal(r.status, 'needs_review');
  assert.equal(r.reason, '이름 일부만 일치');
});

test('카카오 이름이 후보 이름의 앞부분이면(목포회관곱창 ↔ 목포회관) 폐업이 아니라 needs_review', () => {
  const r = matchPlace({ name: '목포회관곱창', region: '신당', regionKeywords: ['서울 중구'] }, [doc('15366522', '목포회관', '서울 중구 마장로9길 36')]);
  assert.equal(r.status, 'needs_review');
  assert.equal(r.reason, '이름 일부만 일치');
});

test('docToPlace 는 업종 분류와 카카오맵 장소 링크도 담는다', async () => {
  const { docToPlace } = await import('../src/kakao/match.js');
  const p = docToPlace({ ...doc('15366522', '목포회관', '서울 중구 마장로9길 36'), category_name: '음식점 > 한식 > 육류,고기 > 곱창,막창', place_url: 'http://place.map.kakao.com/15366522' });
  assert.equal(p.category, '음식점 > 한식 > 육류,고기 > 곱창,막창');
  assert.equal(p.kakaoUrl, 'https://place.map.kakao.com/15366522');
});
