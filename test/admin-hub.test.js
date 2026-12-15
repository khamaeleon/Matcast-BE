import test from 'node:test';
import assert from 'node:assert/strict';

import { frameAncestors, hubOrigins } from '../src/admin/hub.js';

test('허브 주소: https origin 만 남기고, 없으면 기본 허브', () => {
  assert.deepEqual(hubOrigins(undefined), ['https://admin.adpilot.co.kr']);
  assert.deepEqual(hubOrigins("http://evil.example 'none' javascript:x"), ['https://admin.adpilot.co.kr']);
  assert.deepEqual(hubOrigins('https://a.example/x, https://b.example https://a.example'), ['https://a.example', 'https://b.example']);
  assert.deepEqual(hubOrigins('http://localhost:4300'), ['http://localhost:4300']);
  assert.equal(frameAncestors(['https://a.example']), "frame-ancestors 'self' https://a.example");
});
