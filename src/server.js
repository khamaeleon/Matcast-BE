// 맛캐스트 API 서버 실행 (기본 127.0.0.1:4110). 라우트 목록은 src/routes/public.js
import { buildApp } from './app.js';
import { createKakaoLogin } from './auth/kakao.js';
import { pool, query } from './db.js';
import { createGooglePlaces } from './google/places.js';
import { searchKakao } from './kakao/search.js';

const googleKey = process.env.GOOGLE_PLACES_API_KEY?.trim();
const kakaoRestKey = process.env.KAKAO_REST_KEY?.trim();
const publicUrl = (process.env.PUBLIC_URL?.trim() || 'https://matcast.api.adpilot.co.kr').replace(/\/+$/, '');
// 카카오 디벨로퍼스에서 로그인을 켜고 돌아올 주소를 등록한 뒤 KAKAO_LOGIN=1 로 연다
const kakaoLogin = kakaoRestKey && process.env.KAKAO_LOGIN?.trim() === '1'
  ? createKakaoLogin({ restKey: kakaoRestKey, clientSecret: process.env.KAKAO_CLIENT_SECRET?.trim(), adminKey: process.env.KAKAO_ADMIN_KEY?.trim(), redirectUri: `${publicUrl}/auth/kakao/callback` })
  : null;
const app = buildApp({
  query,
  google: googleKey ? createGooglePlaces({ key: googleKey }) : null,
  kakaoLogin,
  admin: {
    password: process.env.ADMIN_PASSWORD?.trim() ?? '',
    kakaoJsKey: process.env.KAKAO_JS_KEY?.trim() ?? '',
    webAppUrl: process.env.WEB_APP_URL?.trim() || undefined,
    searchKakao: kakaoRestKey ? (q) => searchKakao(q, { key: kakaoRestKey }) : null,
  },
  logger: { level: process.env.LOG_LEVEL ?? 'info' },
});
if (!googleKey) app.log.warn('GOOGLE_PLACES_API_KEY 가 없어 가게 사진·영업시간은 비어 있어요');
if (!kakaoLogin) app.log.warn('KAKAO_LOGIN=1 과 KAKAO_REST_KEY 가 없어 앱 로그인·후기 쓰기를 쓸 수 없어요');
if (!process.env.ADMIN_PASSWORD?.trim()) app.log.warn('ADMIN_PASSWORD 가 없어 어드민(/admin)에 로그인할 수 없어요');

const close = async () => {
  await app.close();
  await pool.end();
  process.exit(0);
};
process.on('SIGTERM', close);
process.on('SIGINT', close);

await app.listen({ host: process.env.HOST ?? '127.0.0.1', port: Number(process.env.PORT ?? 4110) });
