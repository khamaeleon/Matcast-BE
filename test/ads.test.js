import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { DEFAULT_ADS } from '../src/ads/settings.js';
import { buildApp } from '../src/app.js';
import { createTestDb } from './helpers/pgliteDb.js';

const UNIT = 'ca-app-pub-1234567890123456/1234567890';
let db, app, token;

before(async () => {
  db = await createTestDb();
  app = buildApp({ query: db.query, admin: { password: 'pw' } });
  token = (await app.inject({ method: 'POST', url: '/admin/api/login', payload: { password: 'pw' } })).json().token;
});
after(async () => {
  await app.close();
  await db.close();
});

const put = (payload, auth = token) => app.inject({ method: 'PUT', url: '/admin/api/ads', headers: { authorization: `Bearer ${auth}` }, payload });
const config = async () => { const { ads } = (await app.inject('/config')).json(); return { ads }; };
const area = (enabled, androidUnit = '') => ({ enabled, androidUnit });

test('저장한 적이 없으면 두 위치 모두 테스트 광고', async () => {
  assert.deepEqual(await config(), { ads: DEFAULT_ADS });
  assert.equal(DEFAULT_ADS.test, true);
});

test('웹 버전에서도 읽을 수 있고, 저장은 로그인해야 한다', async () => {
  assert.equal((await app.inject('/config')).headers['access-control-allow-origin'], '*');
  assert.equal((await put({ test: true, list: area(false), detail: area(false) }, 'x')).statusCode, 401);
  assert.deepEqual(await config(), { ads: DEFAULT_ADS });
});

test('저장하면 앱이 읽는 값이 바뀐다(ID 앞뒤 빈칸은 뺀다)', async () => {
  const res = await put({ test: false, list: area(true, ` ${UNIT} `), detail: area(false) });
  assert.equal(res.statusCode, 200);
  const want = { test: false, list: area(true, UNIT), detail: area(false) };
  assert.deepEqual(res.json().ads, want);
  assert.deepEqual(await config(), { ads: want });
  const admin = await app.inject({ url: '/admin/api/ads', headers: { authorization: `Bearer ${token}` } });
  assert.deepEqual(admin.json().ads, want);
});

test('잘못된 ID·ID 없는 실제 광고·틀린 형식은 저장하지 않는다', async () => {
  const before = await config();
  for (const [payload, message] of [
    [{ test: true, list: area(true, 'ca-app-pub-1234567890123456~1234567890'), detail: area(true) }, /목록 광고 단위 ID/],
    [{ test: false, list: area(true, UNIT), detail: area(true) }, /가게 상세 광고 단위 ID 가 필요/],
    [{ test: 'no', list: area(true), detail: area(true) }, /형식/],
    [{ test: true, list: area(true) }, /형식/],
  ]) {
    const res = await put(payload);
    assert.equal(res.statusCode, 400);
    assert.match(res.json().error, message);
  }
  assert.deepEqual(await config(), before);
});
