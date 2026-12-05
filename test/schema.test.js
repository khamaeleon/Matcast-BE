import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { createTestDb } from './helpers/pgliteDb.js';

let db;
before(async () => {
  db = await createTestDb();
  await db.query(
    `insert into episodes (program_id, episode_no, title, video_id, region)
     values ('ttoganjip', 112, '신당 편', 'yCQxgkJXI5E', '신당')`,
  );
});
after(() => db.close());

const episodeId = async () => (await db.query('select id from episodes limit 1'))[0].id;

test('seed 에 또간집 프로그램이 있다', async () => {
  const rows = await db.query(`select name, short_name, color from programs where id = 'ttoganjip'`);
  assert.deepEqual(rows, [{ name: '또간집', short_name: '또간집', color: '#FF6B3D' }]);
});

test('active 가게는 좌표가 있어야 한다', async () => {
  await assert.rejects(db.query(`insert into places (name, status) values ('좌표없음', 'active')`));
});

test('정해진 상태값만 허용한다', async () => {
  await assert.rejects(
    db.query(`insert into places (name, lat, lng, status) values ('이상한상태', 37.5, 127.0, 'open')`),
  );
});

test('좌표가 있으면 active 로 넣을 수 있다', async () => {
  const rows = await db.query(
    `insert into places (name, lat, lng, status) values ('정상', 37.5, 127.0, 'active') returning status`,
  );
  assert.equal(rows[0].status, 'active');
});

test('kakao_place_id 는 중복될 수 없다', async () => {
  await db.query(`insert into places (name, kakao_place_id) values ('A', '111')`);
  await assert.rejects(db.query(`insert into places (name, kakao_place_id) values ('B', '111')`));
});

test('순위는 1 이상이다', async () => {
  const [p] = await db.query(`insert into places (name) values ('순위0') returning id`);
  await assert.rejects(
    db.query('insert into appearances (place_id, episode_id, rank) values ($1, $2, 0)', [p.id, await episodeId()]),
  );
});

test('같은 가게·회차 출연은 한 번만', async () => {
  const [p] = await db.query(`insert into places (name) values ('중복출연') returning id`);
  const ep = await episodeId();
  await db.query('insert into appearances (place_id, episode_id, rank) values ($1, $2, 1)', [p.id, ep]);
  await assert.rejects(
    db.query('insert into appearances (place_id, episode_id, rank) values ($1, $2, 2)', [p.id, ep]),
  );
});

test('db/seeds/*.sql(가져온 실데이터)가 오류 없이 두 번 적용된다', async () => {
  const real = await createTestDb({ withProgramSeeds: true });
  const before = await real.query('select count(*)::int n from appearances');
  const { seeds } = await import('../scripts/sqlFiles.js');
  for (const { sql } of await seeds()) await real.exec(sql);
  const again = await real.query('select count(*)::int n from appearances');
  assert.deepEqual(again, before);
  await real.close();
});

test('기본 테스트 DB 에는 가게 데이터가 없다(테스트끼리 독립)', async () => {
  assert.deepEqual(await db.query(`select count(*)::int n from episodes where program_id = 'ttoganjip' and episode_no <> 112`), [{ n: 0 }]);
});

test('영상이 없는 회차도 넣을 수 있다 (video_id 는 비워도 된다)', async () => {
  const rows = await db.query(
    `insert into episodes (program_id, episode_no, title, video_id, region)
     values ('ttoganjip', 9001, '영상 없는 회차', null, '서울') returning video_id`,
  );
  assert.equal(rows[0].video_id, null);
});
