// Fastify 앱 만들기. DB 쿼리 함수를 받아서 테스트(PGlite)와 실서버(pg)가 같은 앱을 쓴다.
import Fastify from 'fastify';

import publicRoutes from './routes/public.js';

export function buildApp({ query, logger = false }) {
  const app = Fastify({ logger });
  app.register(publicRoutes, { query });
  return app;
}
