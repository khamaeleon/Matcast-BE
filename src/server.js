// 맛캐스트 API 서버 실행 (기본 127.0.0.1:4110). 라우트 목록은 src/routes/public.js
import { buildApp } from './app.js';
import { pool, query } from './db.js';

const app = buildApp({ query, logger: { level: process.env.LOG_LEVEL ?? 'info' } });

const close = async () => {
  await app.close();
  await pool.end();
  process.exit(0);
};
process.on('SIGTERM', close);
process.on('SIGINT', close);

await app.listen({ host: process.env.HOST ?? '127.0.0.1', port: Number(process.env.PORT ?? 4110) });
