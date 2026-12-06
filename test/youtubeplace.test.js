import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mergeProgramData, SOURCE, toChannelData } from '../src/import/youtubeplace.js';

const data = {
  channelList: [{ keyName: 2, label: '또간집' }, { keyName: 1, label: '먹을텐데' }],
  contentList: [
    { id: 10, ytbVideoId: 'v73', title: '진해 찐로컬 맛집 | 또간집 EP.73', publishedAt: '2025-03-27T15:00:00.000Z', fk_channelId: 2, restaurantIds: [1, 2] },
    { id: 11, ytbVideoId: 'v74', title: '또간집 EP.74 부산', publishedAt: '2025-04-03T15:00:00.000Z', fk_channelId: 2, restaurantIds: [3] },
    { id: 20, ytbVideoId: 'm2', title: '성시경의 먹을텐데 l 압구정 뉴 델리', publishedAt: '2025-03-10T15:00:00.000Z', fk_channelId: 1, restaurantIds: [4] },
    { id: 21, ytbVideoId: 'm1', title: '성시경의 먹을텐데 l 학동역 향동가', publishedAt: '2025-02-01T15:00:00.000Z', fk_channelId: 1, restaurantIds: [5, 404] },
  ],
  restaurantList: [
    { id: 1, name: '아구훈감', address: '경남 창원시 진해구 1', roadAddress: '경남 창원시 진해구 중원로 1' },
    { id: 2, name: '고향(진해점)', address: '경남 창원시 진해구 2', roadAddress: '' },
    { id: 3, name: '부산문현곱창', address: '부산 남구 문현동 3', roadAddress: '부산 남구 고동골로 3' },
    { id: 4, name: '뉴 델리', address: '서울 강남구 신사동 613-15', roadAddress: '서울 강남구 논현로176길 28' },
    { id: 5, name: '향동가', address: '서울 강남구 논현동 79-4', roadAddress: '서울 강남구 논현로136길 15 1층' },
  ],
};

test('또간집처럼 제목에 EP 번호가 있으면 그 번호, 영상 id·방송일을 그대로 쓴다', () => {
  const { episodes, candidates } = toChannelData(data, 2);
  assert.deepEqual(episodes.map((e) => [e.episodeNo, e.videoId, e.publishedAt, e.region]), [
    [73, 'v73', '2025-03-27', '경남 창원시'],
    [74, 'v74', '2025-04-03', '부산 남구'],
  ]);
  assert.equal(episodes[0].title, '진해 찐로컬 맛집 | 또간집 EP.73');
  assert.deepEqual(candidates.map((c) => [c.episodeNo, c.name, c.region, c.regionKeywords[0]]), [
    [73, '아구훈감', '경남 창원시', '창원시'],
    [73, '고향', '경남 창원시', '창원시'],
    [74, '부산문현곱창', '부산 남구', '부산 남구'],
  ]);
  assert.deepEqual(candidates[0].sources, [SOURCE, 'https://www.youtube.com/watch?v=v73']);
});

test('EP 번호가 없는 채널은 올린 날짜 순서로 1회, 2회… — 목록에 없는 가게 id 는 건너뛴다', () => {
  const { episodes, candidates } = toChannelData(data, 1);
  assert.deepEqual(episodes.map((e) => [e.episodeNo, e.videoId]), [[1, 'm1'], [2, 'm2']]);
  assert.deepEqual(candidates.map((c) => [c.episodeNo, c.name]), [[1, '향동가'], [2, '뉴 델리']]);
});

test('이미 있는 데이터와 합칠 때: 직접 조사한 회차·후보는 그대로, 예전 수집분만 새 것으로 바꾼다', () => {
  const existing = {
    episodes: [
      { episodeNo: 105, title: '직접 조사', videoId: 'own', region: '영월', regionKeywords: ['영월군'] },
      { episodeNo: 73, title: '예전 수집', videoId: 'old', region: 'x', regionKeywords: [], source: 'youtubeplace' },
    ],
    candidates: [
      { episodeNo: 105, name: '박가네', rank: 1, sources: ['https://www.youtube.com/watch?v=own'] },
      { episodeNo: 73, name: '옛후보', sources: [SOURCE] },
    ],
  };
  const fresh = toChannelData(data, 2);
  const merged = mergeProgramData(existing, fresh);
  assert.deepEqual(merged.episodes.map((e) => [e.episodeNo, e.videoId]), [[73, 'v73'], [74, 'v74'], [105, 'own']]);
  assert.deepEqual(merged.candidates.map((c) => c.name), ['아구훈감', '고향', '부산문현곱창', '박가네']);
  assert.equal(merged.candidates.find((c) => c.name === '박가네').rank, 1);
});

test('같은 회차 번호를 직접 조사한 회차가 이미 쓰고 있으면 직접 조사한 쪽을 남긴다', () => {
  const existing = { episodes: [{ episodeNo: 74, title: '직접', videoId: 'mine', region: '부산', regionKeywords: ['부산'] }], candidates: [] };
  const merged = mergeProgramData(existing, toChannelData(data, 2));
  assert.equal(merged.episodes.find((e) => e.episodeNo === 74).videoId, 'mine');
  assert.ok(!merged.candidates.some((c) => c.name === '부산문현곱창'), '밀려난 회차의 후보도 빼야 한다');
});

test('주소가 \'전남광주\'(통합 시도명)로 적힌 가게는 카카오에 예전 이름(광주 ○구 / 전남 ○○시)으로도 찾는다', () => {
  const d = {
    contentList: [{ id: 1, ytbVideoId: 'g', title: 't', publishedAt: '2026-01-01', fk_channelId: 9, restaurantIds: [1, 2] }],
    restaurantList: [
      { id: 1, name: '광주집', address: '', roadAddress: '전남광주 북구 우치로 1' },
      { id: 2, name: '순천집', address: '', roadAddress: '전남광주 순천시 중앙로 2' },
    ],
  };
  const { candidates } = toChannelData(d, 9);
  assert.deepEqual(candidates.map((c) => [c.region, c.regionKeywords]), [
    ['광주 북구', ['광주 북구', '전남광주 북구']],
    ['전남 순천시', ['순천시']],
  ]);
});
