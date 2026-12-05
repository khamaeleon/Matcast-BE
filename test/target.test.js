import assert from 'node:assert/strict';
import { test } from 'node:test';

import { searchTarget } from '../src/import/target.js';

const ep = { episodeNo: 105, region: '영월', regionKeywords: ['영월군'] };

test('후보에 지역이 없으면 회차 지역으로 찾는다', () => {
  assert.deepEqual(searchTarget({ name: '박가네' }, ep), { name: '박가네', region: '영월', regionKeywords: ['영월군'] });
});

test('후보에 지역이 있으면 그 지역으로 찾는다 (한 회차에 여러 도시가 나오는 프로그램)', () => {
  const c = { name: '만다복', region: '인천 중구', regionKeywords: ['인천 중구'] };
  assert.deepEqual(searchTarget(c, { ...ep, region: '여러 지역', regionKeywords: [] }), {
    name: '만다복', region: '인천 중구', regionKeywords: ['인천 중구'],
  });
});
