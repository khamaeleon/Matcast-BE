import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findChannelRows, toProgramData, unescapeJsString } from '../src/import/dogumaster.js';

test('작은따옴표 JS 문자열 이스케이프를 푼다', () => {
  assert.equal(unescapeJsString(String.raw`a\'b\\c\x20dé\n`), "a'b\\c dé\n");
});

test('번들에서 채널 코드가 맞는 JSON.parse 배열을 찾는다', () => {
  const js = String.raw`var a=JSON.parse('[{"id":"1","channel_code":"sg","shop_kor":"탐진\xa0머릿고기"}]'),b=JSON.parse('[{"id":"1","channel_code":"tg","shop_kor":"만다복","desc":"\\"따옴표\\" 그리고 \'작은\'"}]');`;
  assert.equal(findChannelRows(js, 'sg')[0].shop_kor, '탐진 머릿고기');
  assert.deepEqual(findChannelRows(js, 'tg')[0].desc, '"따옴표" 그리고 \'작은\'');
  assert.equal(findChannelRows(js, 'wd'), null);
});

const row = (o) => ({ shop_kor: '', menu: '', address_level1: '서울', address_level2: '중구', ...o });

test('회차·날짜·지역을 정리하고, 회차 없는 가게는 0회로 묶는다', () => {
  const { episodes, candidates, dropped } = toProgramData([
    row({ youtube_episode: '101', youtube_date: '20070604', shop_kor: '연경', menu: '하얀짜장면', address_level1: '인천' }),
    row({ youtube_episode: '101', shop_kor: '연경', address_level1: '인천' }), // 같은 회차 같은 가게 → 하나로
    row({ youtube_episode: '3', youtube_date: '2015.08.28', shop_kor: 'The담다(구 대흥식당)', address_level1: '경기', address_level2: '파주시', youtube_id: 'abc' }),
    row({ shop_kor: '대치정육식당', address_level2: '강남구' }),
    row({ shop_kor: '연경', address_level1: '인천' }), // 회차를 아는 가게가 0회에도 → 버린다
  ], { programName: '생활의 달인', source: 'https://example.com' });

  assert.equal(dropped, 2);
  assert.deepEqual(candidates.map((c) => [c.episodeNo, c.name, c.region, c.regionKeywords[0]]), [
    [101, '연경', '인천 중구', '인천 중구'],
    [3, 'The담다', '경기 파주시', '파주시'],
    [0, '대치정육식당', '서울 강남구', '서울 강남구'],
  ]);
  assert.deepEqual(episodes.map((e) => [e.episodeNo, e.title, e.videoId, e.publishedAt, e.region]), [
    [0, '회차 정보 없음', null, null, '회차 미확인'],
    [3, '생활의 달인 3회', 'abc', '2015-08-28', '경기 파주시'],
    [101, '생활의 달인 101회', null, '2007-06-04', '인천 중구'],
  ]);
});

test('백반기행처럼 air_no 와 회차 제목(desc)이 있으면 제목에 쓴다', () => {
  const { episodes } = toProgramData(
    [row({ air_no: '1', desc: '1회 당신이 꿈꾸는 남도 백반 – 전남 강진', shop_kor: '우리식당', address_level1: '전남', address_level2: '강진군' })],
    { programName: '백반기행', source: 'x', titleFromDesc: true },
  );
  assert.equal(episodes[0].episodeNo, 1);
  assert.equal(episodes[0].title, '1회 당신이 꿈꾸는 남도 백반 – 전남 강진');
});

test('잘못된 방송일(예: 20160024, 2016.13.01)은 비운다 — DB 에 넣다 실패하지 않게', () => {
  const { episodes } = toProgramData([
    row({ youtube_episode: '1', youtube_date: '20160024', shop_kor: '가' }),
    row({ youtube_episode: '2', youtube_date: '2016.13.01', shop_kor: '나' }),
    row({ youtube_episode: '3', youtube_date: '20150230', shop_kor: '다' }),
    row({ youtube_episode: '4', youtube_date: '20240229', shop_kor: '라' }),
  ], { programName: 'x', source: 'x' });
  assert.deepEqual(episodes.map((e) => e.publishedAt), [null, null, null, '2024-02-29']);
});
