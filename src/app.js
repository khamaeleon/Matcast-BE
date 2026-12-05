// Fastify 앱 만들기. DB 쿼리 함수를 받아서 테스트(PGlite)와 실서버(pg)가 같은 앱을 쓴다.
import Fastify from 'fastify';

import detailsRoutes from './routes/details.js';
import publicRoutes from './routes/public.js';

/** google: createGooglePlaces(...) 결과, 없으면 사진·영업시간은 빈 값 */
export function buildApp({ query, google = null, logger = false }) {
  const app = Fastify({ logger });
  app.register(publicRoutes, { query });
  app.register(detailsRoutes, { query, google });
  return app;
}
