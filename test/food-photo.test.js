import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

import { buildApp } from '../src/app.js';
import { createTestDb } from './helpers/pgliteDb.js';

const PASSWORD = 'pw';
const jpeg = (tag, size = 300) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(tag), Buffer.alloc(size), Buffer.from([0xff, 0xd9])]);
const body = (tag, extra = {}) => ({ large: jpeg(`L${tag}`).toString('base64'), thumb: jpeg(`S${tag}`).toString('base64'), ...extra });

let db, dir, app, token, a, b;

before(async () => {
  db = await createTestDb();
  dir = await mkdtemp(join(tmpdir(), 'matcast-food-'));
  app = buildApp({ query: db.query, admin: { password: PASSWORD }, foodPhotoDir: dir });
  token = (await app.inject({ method: 'POST', url: '/admin/api/login', payload: { password: PASSWORD } })).json().token;
  const add = async (name) => (await api('POST', '/places', { place: { name, lat: 37.5, lng: 127 }, appearances: [{ programId: 'my_picks', episodeNo: 0 }] })).json().id;
  a = await add('박가네');
  b = await add('마차갈비');
});
after(async () => {
  await app.close();
  await db.close();
  await rm(dir, { recursive: true, force: true });
});

const api = (method, url, payload) => app.inject({ method, url: `/admin/api${url}`, headers: { authorization: `Bearer ${token}` }, payload });
const photoOf = async (id) => (await app.inject('/places')).json().find((p) => p.id === id).foodPhoto;

test('사진이 없는 가게는 foodPhoto 가 null', async () => {
  assert.equal(await photoOf(a), null);
});

test('올리면 /places 에 큰 사진·작은 사진·출처가 나오고 파일을 오래 캐시할 수 있다', async () => {
  const res = await api('PUT', `/places/${a}/food-photo`, body('1', { credit: ' 사진 제공 박가네 ' }));
  assert.equal(res.statusCode, 200);
  const p = await photoOf(a);
  assert.match(p.url, /^\/food-photos\/[0-9a-f]{32}\.jpg$/);
  assert.equal(p.thumbUrl, p.url.replace('.jpg', '-s.jpg'));
  assert.equal(p.credit, '사진 제공 박가네');
  assert.deepEqual(res.json().foodPhoto, p);
  assert.deepEqual((await api('GET', `/places/${a}`)).json().foodPhoto, p);
  const file = await app.inject(p.url);
  assert.equal(file.statusCode, 200);
  assert.equal(file.headers['content-type'], 'image/jpeg');
  assert.equal(file.headers['x-content-type-options'], 'nosniff');
  assert.match(file.headers['cache-control'], /immutable/);
  assert.deepEqual(file.rawPayload, jpeg('L1'));
  assert.deepEqual((await app.inject(p.thumbUrl)).rawPayload, jpeg('S1'));
});

test('바꾸면 주소가 바뀌고 옛 파일은 지워진다', async () => {
  const old = await photoOf(a);
  await api('PUT', `/places/${a}/food-photo`, body('2'));
  const now = await photoOf(a);
  assert.notEqual(now.url, old.url);
  assert.equal(now.credit, null);
  assert.equal((await app.inject(old.url)).statusCode, 404);
  assert.equal((await readdir(dir)).length, 2);
});

test('출처만 고칠 수 있고, 사진이 없는 가게는 고칠 수 없다', async () => {
  assert.equal((await api('PATCH', `/places/${a}/food-photo`, { credit: '직접 촬영' })).statusCode, 200);
  assert.equal((await photoOf(a)).credit, '직접 촬영');
  assert.equal((await api('PATCH', `/places/${b}/food-photo`, { credit: 'x' })).statusCode, 404);
});

test('같은 사진을 두 가게가 쓰면 한쪽을 지워도 다른 쪽은 남는다', async () => {
  await api('PUT', `/places/${b}/food-photo`, body('2'));
  const shared = await photoOf(a);
  assert.equal((await photoOf(b)).url, shared.url);
  assert.equal((await api('DELETE', `/places/${b}/food-photo`)).statusCode, 200);
  assert.equal(await photoOf(b), null);
  assert.equal((await app.inject(shared.url)).statusCode, 200);
});

test('목록에서 사진 없는 가게만 고를 수 있고, 있는지 표시된다', async () => {
  const none = (await api('GET', '/places?photo=none')).json();
  assert.deepEqual(none.items.map((p) => p.id), [b]);
  assert.equal(none.total, 1);
  const all = (await api('GET', '/places')).json().items;
  assert.equal(all.find((p) => p.id === a).hasFoodPhoto, true);
  assert.equal(all.find((p) => p.id === b).hasFoodPhoto, false);
});

test('가게 정보를 고쳐도 사진은 남는다', async () => {
  await api('PATCH', `/places/${a}`, { place: { name: '박가네 본점' } });
  assert.ok(await photoOf(a));
});

test('잘못된 요청은 거절하고 기존 사진은 그대로', async () => {
  const before = await photoOf(a);
  assert.equal((await app.inject({ method: 'PUT', url: `/admin/api/places/${a}/food-photo`, payload: body('9') })).statusCode, 401);
  assert.equal((await app.inject({ method: 'DELETE', url: `/admin/api/places/${a}/food-photo` })).statusCode, 401);
  const png = Buffer.from('89504e470d0a1a0a', 'hex').toString('base64');
  assert.equal((await api('PUT', `/places/${a}/food-photo`, { large: png, thumb: png })).statusCode, 400);
  assert.equal((await api('PUT', `/places/${a}/food-photo`, { large: 'x' })).statusCode, 400);
  assert.equal((await api('PUT', `/places/${a}/food-photo`, body('9', { large: jpeg('L', 601 * 1024).toString('base64') }))).statusCode, 400);
  assert.equal((await api('PUT', '/places/999999/food-photo', body('9'))).statusCode, 404);
  assert.deepEqual(await photoOf(a), before);
  assert.equal((await readdir(dir)).length, 2);
});

test('사진 주소로 다른 파일을 읽을 수 없다', async () => {
  for (const u of ['/food-photos/..%2f..%2fpackage.json', '/food-photos/meta.json', `/food-photos/${'0'.repeat(32)}.jpg`]) {
    assert.equal((await app.inject(u)).statusCode, 404);
  }
});

test('안 쓰는 옛 파일을 지우지 못해도 저장은 성공으로 알린다', async () => {
  const first = (await api('PUT', `/places/${a}/food-photo`, body('stuck1'))).json().foodPhoto;
  // 파일 자리에 폴더를 둬서 지우기를 실패시킨다
  const old = join(dir, first.url.split('/').pop());
  await rm(old);
  await mkdir(old);
  const res = await api('PUT', `/places/${a}/food-photo`, body('stuck2'));
  assert.equal(res.statusCode, 200);
  assert.notEqual(res.json().foodPhoto.url, first.url);
});
