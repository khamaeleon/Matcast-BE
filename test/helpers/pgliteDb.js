// 테스트용 인메모리 Postgres(PGlite). 실제 DB 와 같은 순서로 마이그레이션·seed 를 적용한다.
import { PGlite } from '@electric-sql/pglite';

import { migrations, seeds } from '../../scripts/sqlFiles.js';

export async function createTestDb() {
  const pg = new PGlite();
  for (const { sql } of [...(await migrations()), ...(await seeds())]) await pg.exec(sql);
  return {
    async query(text, params = []) {
      const { rows } = await pg.query(text, params);
      return rows;
    },
    exec: (sql) => pg.exec(sql),
    close: () => pg.close(),
  };
}
