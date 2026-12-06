import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

import { buildApp } from '../src/app.js';

const PASSWORD = 'pw';
let dir;
let app;
let token;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'matcast-apk-'));
  app = buildApp({ query: async () => [], admin: { password: PASSWORD }, apkDir: dir });
  token = (await app.inject({ method: 'POST', url: '/admin/api/login', payload: { password: PASSWORD } })).json().token;
});
after(async () => {
  await app.close();
  await rm(dir, { recursive: true, force: true });
});

const authed = () => ({ authorization: `Bearer ${token}` });

test('아직 올린 APK 가 없으면 정보는 null, 파일은 404, 페이지는 열린다', async () => {
  assert.deepEqual((await app.inject('/download/info')).json(), { apk: null });
  assert.equal((await app.inject('/download/matcast.apk')).statusCode, 404);
  const page = await app.inject('/download');
  assert.equal(page.statusCode, 200);
  assert.match(page.headers['content-type'], /text\/html/);
  assert.match(page.body, /맛캐스트/);
  assert.match(page.body, /noindex/);
});

test('로그인 없이 APK 를 올릴 수 없다', async () => {
  const res = await app.inject({ method: 'POST', url: '/admin/api/apk/start', payload: { size: 10, version: '1.0.0' } });
  assert.equal(res.statusCode, 401);
});

test('zip 이 아닌 파일은 첫 조각에서 막는다', async () => {
  const { id } = (await app.inject({ method: 'POST', url: '/admin/api/apk/start', headers: authed(), payload: { size: 4, version: '1.0.0' } })).json();
  const res = await app.inject({
    method: 'PUT', url: `/admin/api/apk/chunk?id=${id}&offset=0`,
    headers: { ...authed(), 'content-type': 'application/octet-stream' }, payload: Buffer.from('nope'),
  });
  assert.equal(res.statusCode, 400);
  assert.match(res.json().error, /APK/);
});

test('조각으로 올리면 공개 페이지에서 같은 파일을 내려받는다', async () => {
  const file = Buffer.concat([Buffer.from('PK'), Buffer.alloc(1000, 7)]);
  const start = await app.inject({ method: 'POST', url: '/admin/api/apk/start', headers: authed(), payload: { size: file.length, version: '0.1.0 (3)' } });
  assert.equal(start.statusCode, 200);
  const { id } = start.json();
  for (const [offset, part] of [[0, file.subarray(0, 600)], [600, file.subarray(600)]]) {
    const res = await app.inject({
      method: 'PUT', url: `/admin/api/apk/chunk?id=${id}&offset=${offset}`,
      headers: { ...authed(), 'content-type': 'application/octet-stream' }, payload: part,
    });
    assert.equal(res.statusCode, 200, res.body);
  }
  const done = await app.inject({ method: 'POST', url: '/admin/api/apk/finish', headers: authed(), payload: { id } });
  assert.equal(done.statusCode, 200, done.body);
  assert.equal(done.json().apk.version, '0.1.0 (3)');

  const info = (await app.inject('/download/info')).json().apk;
  assert.equal(info.size, file.length);
  assert.equal(info.sha256, createHash('sha256').update(file).digest('hex'));
  assert.deepEqual((await app.inject({ url: '/admin/api/apk', headers: authed() })).json().apk, info);

  const dl = await app.inject('/download/matcast.apk');
  assert.equal(dl.statusCode, 200);
  assert.equal(dl.headers['content-type'], 'application/vnd.android.package-archive');
  assert.match(dl.headers['content-disposition'], /matcast-0\.1\.0-3\.apk/);
  assert.ok(dl.rawPayload.equals(file));
});
