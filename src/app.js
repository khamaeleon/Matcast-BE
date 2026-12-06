// Fastify 앱 만들기. DB 쿼리 함수를 받아서 테스트(PGlite)와 실서버(pg)가 같은 앱을 쓴다.
import Fastify from 'fastify';

import { createApkStore } from './download/store.js';
import downloadRoutes from './download/routes.js';
import adminRoutes from './routes/admin.js';
import detailsRoutes from './routes/details.js';
import publicRoutes from './routes/public.js';

/**
 * google: createGooglePlaces(...) 결과, 없으면 사진·영업시간은 빈 값
 * admin: { password, kakaoJsKey, searchKakao } — 어드민(/admin). password 가 없으면 로그인이 막힌다
 * apkDir: 테스트 APK 를 둘 폴더(기본 APK_DIR 또는 /app/downloads) — 어드민 'APK 배포' 탭 → GET /download
 */
export function buildApp({ query, google = null, admin = {}, apkDir, logger = false }) {
  const apkStore = createApkStore(apkDir);
  const app = Fastify({ logger });
  app.register(publicRoutes, { query });
  app.register(detailsRoutes, { query, google });
  app.register(adminRoutes, { query, ...admin, apkStore });
  app.register(downloadRoutes, { store: apkStore });
  return app;
}
