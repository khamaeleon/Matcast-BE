// 테스트용 인메모리 Postgres(PGlite). 실제 DB 와 같은 순서로 마이그레이션·seed 를 적용한다.
// 기본은 db/seed.sql(프로그램 목록)까지만 — 테스트가 실데이터(db/seeds/*.sql)에 기대지 않게.
// withProgramSeeds: true 면 db/seeds/*.sql 까지 적용(실데이터 검증용).
import { PGlite } from '@electric-sql/pglite';

import { migrations, seeds } from '../../scripts/sqlFiles.js';

export async function createTestDb({ withProgramSeeds = false } = {}) {
  const pg = new PGlite();
  const seedFiles = await seeds();
  const files = [...(await migrations()), ...(withProgramSeeds ? seedFiles : seedFiles.slice(0, 1))];
  for (const { sql } of files) await pg.exec(sql);
  return {
    async query(text, params = []) {
      const { rows } = await pg.query(text, params);
      return rows;
    },
    exec: (sql) => pg.exec(sql),
    close: () => pg.close(),
  };
}
