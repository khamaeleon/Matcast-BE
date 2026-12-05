// 적용 순서: db/migrations/*.sql → db/seed.sql → db/seeds/*.sql (각각 이름순)
// migrate.js 와 테스트 DB(test/helpers/pgliteDb.js)가 같은 순서를 쓴다.
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');

async function sqlIn(dir) {
  const full = join(root, dir);
  const names = (await readdir(full).catch(() => [])).filter((f) => f.endsWith('.sql')).sort();
  return Promise.all(names.map(async (name) => ({ name, sql: await readFile(join(full, name), 'utf8') })));
}

export const migrations = () => sqlIn('db/migrations');

export async function seeds() {
  const base = { name: 'seed.sql', sql: await readFile(join(root, 'db', 'seed.sql'), 'utf8') };
  return [base, ...(await sqlIn('db/seeds'))];
}
