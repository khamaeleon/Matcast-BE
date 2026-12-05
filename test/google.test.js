import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createGooglePlaces, isPhotoName, pickCandidate } from '../src/google/places.js';

const spot = { name: '목포회관곱창', address: '서울 중구 마장로9길 36', lat: 37.5665, lng: 127.0230 };
const cand = (id, name, lat, lng) => ({ id, displayName: { text: name }, location: { latitude: lat, longitude: lng } });

test('pickCandidate: 150m 안에서 가장 가까운 곳, 이름이 맞는 곳을 먼저', () => {
  assert.equal(pickCandidate([cand('far', '목포회관', 37.58, 127.02), cand('near', '다른집', 37.5666, 127.0231)], spot), 'near');
  assert.equal(pickCandidate([cand('a', '다른집', 37.5665, 127.0230), cand('b', '목포회관 곱창', 37.5670, 127.0232)], spot), 'b');
  assert.equal(pickCandidate([cand('far', '목포회관곱창', 37.60, 127.02)], spot), null);
  assert.equal(pickCandidate([], spot), null);
});

test('isPhotoName: places/<id>/photos/<id> 모양만 허용(다른 주소로 새지 않게)', () => {
  assert.equal(isPhotoName('places/ChIJabc/photos/AUc7x_1-2'), true);
  assert.equal(isPhotoName('places/ChIJabc/photos/x/../../evil'), false);
  assert.equal(isPhotoName('https://evil.example/x'), false);
  assert.equal(isPhotoName('places/a/reviews/b'), false);
});

function fakeFetch(routes) {
  const calls = [];
  const fetchImpl = async (url, opts = {}) => {
    calls.push({ url: String(url), opts });
    for (const [pattern, body] of routes) {
      if (String(url).includes(pattern)) return { ok: true, status: 200, json: async () => body };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  return { fetchImpl, calls };
}

test('findPlaceId: 키·필드마스크·위치 기준을 보내고 고른 id 를 돌려준다', async () => {
  const { fetchImpl, calls } = fakeFetch([['places:searchText', { places: [cand('G1', '목포회관곱창', 37.5666, 127.0231)] }]]);
  const g = createGooglePlaces({ key: 'KEY', fetchImpl });
  assert.equal(await g.findPlaceId(spot), 'G1');
  const c = calls[0];
  assert.equal(c.opts.method, 'POST');
  assert.equal(c.opts.headers['X-Goog-Api-Key'], 'KEY');
  assert.equal(c.opts.headers['X-Goog-FieldMask'], 'places.id,places.displayName,places.location');
  const body = JSON.parse(c.opts.body);
  assert.equal(body.textQuery, '목포회관곱창 서울 중구 마장로9길 36');
  assert.deepEqual(body.locationBias.circle.center, { latitude: 37.5665, longitude: 127.0230 });
});

test('details: 사진(출처 포함)·영업시간·구글지도 링크', async () => {
  const { fetchImpl, calls } = fakeFetch([['places/G1', {
    photos: [{ name: 'places/G1/photos/P1', widthPx: 1200, heightPx: 900, authorAttributions: [{ displayName: '홍길동', uri: 'https://maps.google.com/u/1' }] }],
    regularOpeningHours: { weekdayDescriptions: ['월요일: 오전 11:00~오후 10:00'] },
    googleMapsUri: 'https://maps.google.com/?cid=1',
  }]]);
  const g = createGooglePlaces({ key: 'KEY', fetchImpl });
  assert.deepEqual(await g.details('G1'), {
    photos: [{ name: 'places/G1/photos/P1', width: 1200, height: 900, attributions: [{ name: '홍길동', uri: 'https://maps.google.com/u/1' }] }],
    openingHours: ['월요일: 오전 11:00~오후 10:00'],
    googleMapsUri: 'https://maps.google.com/?cid=1',
  });
  assert.match(calls[0].url, /languageCode=ko/);
  assert.equal(calls[0].opts.headers['X-Goog-FieldMask'], 'photos,regularOpeningHours.weekdayDescriptions,googleMapsUri');
});

test('photoUri: 키가 붙은 media 를 서버에서 불러 키 없는 photoUri 를 돌려준다', async () => {
  const { fetchImpl, calls } = fakeFetch([['/media', { photoUri: 'https://lh3.googleusercontent.com/p/abc' }]]);
  const g = createGooglePlaces({ key: 'KEY', fetchImpl });
  assert.equal(await g.photoUri('places/G1/photos/P1', 800), 'https://lh3.googleusercontent.com/p/abc');
  assert.equal(calls[0].url, 'https://places.googleapis.com/v1/places/G1/photos/P1/media?maxWidthPx=800&skipHttpRedirect=true&key=KEY');
});
