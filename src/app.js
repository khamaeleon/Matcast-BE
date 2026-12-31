// Fastify 앱 만들기. DB 쿼리 함수를 받아서 테스트(PGlite)와 실서버(pg)가 같은 앱을 쓴다.
import Fastify from 'fastify';

import { createApkStore } from './download/store.js';
import downloadRoutes from './download/routes.js';
import adminRoutes from './routes/admin.js';
import { createFoodPhotoStore } from './photos/store.js';
import authRoutes from './routes/auth.js';
import detailsRoutes from './routes/details.js';
import { foodPhotoFiles } from './routes/foodPhotos.js';
import publicRoutes from './routes/public.js';
import reviewRoutes from './routes/reviews.js';

/**
 * google: createGooglePlaces(...) 결과, 없으면 사진·영업시간은 빈 값
 * admin: { password, kakaoJsKey, searchKakao } — 어드민(/admin). password 가 없으면 로그인이 막힌다
 * kakaoLogin: createKakaoLogin(...) 결과, 없으면 앱 로그인을 쓸 수 없다(후기는 가린 채)
 * apkDir: 테스트 APK 를 둘 폴더(기본 APK_DIR 또는 /app/downloads) — 어드민 'APK 배포' 탭 → GET /download
 * foodPhotoDir: 어드민이 등록한 음식 사진을 둘 폴더(기본 FOOD_PHOTO_DIR 또는 /app/food-photos) → GET /food-photos/<파일>
 */
export function buildApp({ query, google = null, kakaoLogin = null, admin = {}, apkDir, foodPhotoDir, logger = false }) {
  const apkStore = createApkStore(apkDir);
  const foodPhotoStore = createFoodPhotoStore(foodPhotoDir);
  const app = Fastify({ logger });
  // 공개 API(/places, /programs, /photos …)는 앱 웹 버전(https://matcast.adpilot.co.kr — 다른 도메인)에서도 부른다.
  // 누구나 읽는 데이터라 MHz-BE 처럼 모든 곳에 열어 둔다. 어드민(/admin)·APK(/download)는 제외
  app.addHook('onSend', async (req, reply) => {
    if (!/^\/(admin|download)(\/|$|\?)/.test(req.url)) reply.header('access-control-allow-origin', '*');
  });
  app.register(publicRoutes, { query, loginReady: !!kakaoLogin });
  app.register(detailsRoutes, { query, google });
  app.register(authRoutes, { query, kakao: kakaoLogin });
  app.register(reviewRoutes, { query, loginReady: !!kakaoLogin });
  app.register(adminRoutes, { query, ...admin, apkStore, foodPhotoStore });
  app.register(foodPhotoFiles, { store: foodPhotoStore });
  app.register(downloadRoutes, { store: apkStore });
  return app;
}
