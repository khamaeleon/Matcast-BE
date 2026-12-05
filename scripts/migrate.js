// db/migrations/*.sql 중 아직 적용하지 않은 파일을 순서대로 적용하고, db/seed.sql · db/seeds/*.sql 을 실행한다.
// seed 는 upsert(on conflict) 라 여러 번 실행해도 안전하다.
import { pool } from '../src/db.js';
import { migrations, seeds } from './sqlFiles.js';

const client = await pool.connect();
try {
  await client.query(`
    create table if not exists schema_migrations (
      name text primary key,
      applied_at timestamptz not null default now()
    )`);
  const { rows } = await client.query('select name from schema_migrations');
  const applied = new Set(rows.map((r) => r.name));

  for (const { name, sql } of await migrations()) {
    if (applied.has(name)) continue;
    await client.query('begin');
    try {
      await client.query(sql);
      await client.query('insert into schema_migrations (name) values ($1)', [name]);
      await client.query('commit');
      console.log(`적용: ${name}`);
    } catch (e) {
      await client.query('rollback');
      throw new Error(`${name} 적용 실패: ${e.message}`);
    }
  }

  for (const { name, sql } of await seeds()) {
    await client.query(sql);
    console.log(`seed: ${name}`);
  }
} finally {
  client.release();
  await pool.end();
}
