# 맛캐스트(Matcast, 가칭) — Backend (Node.js API 서버)

방송 맛집 모음집 지도 앱 [Matcast-FE](https://github.com/khamaeleon/Matcast-FE)에 가게 데이터를 내려주는 API 서버. 첫 프로그램은 유튜브 「또간집」(@STUDIO_SUZE).

- 진행 상황·남은 확인: `docs/handoff.md` (클라우드 채팅에서 옮겨 올 때 쓴 인수인계)
- 설계: `docs/superpowers/specs/2026-12-05-matcast-design.md`, 구현 계획: `docs/superpowers/plans/2026-12-05-matcast-mvp.md`
- 구조와 스펙은 MHz-BE(khamaeleon/Mhz-BE)를 따른다: Fastify 5 + pg, ESM, `node --env-file=.env`.
- 사용자는 한국어로 소통한다. 답변·커밋 메시지·주석은 한국어.

## 데이터 모델

- 가게(`places`)가 중심 단위. 회차 출연은 `appearances`(place ↔ episode). 프로그램(`programs`)은 카테고리처럼 쓰이고 앱에서 뱃지로 보인다.
- 한 가게가 여러 프로그램·회차에 나오면 `places` 한 행(같은 `kakao_place_id`)에 출연이 여러 개.
- 앱에는 `status = 'active'` 가게만 내려준다. `hidden`(확인 필요·제외), `closed`(폐업·이전).
- 사진·영업시간은 Google Places API (New): `src/google/places.js`, `src/routes/details.js`. 약관상 저장은 `google_place_id` 만, 사진·영업시간은 메모리 캐시만. 키는 서버 `.env` 의 `GOOGLE_PLACES_API_KEY`(앱에 넣지 않음). 사진에는 촬영자 출처 표시 필수.
- 프로그램: 또간집(직접 조사), 맛있는 녀석들·백반기행·생활의 달인·3대천왕·수요미식회(도구마스터 TV맛집지도 → `npm run fetch:dogumaster -- <id>` → `npm run import -- <id>`). 작업 공간에서는 dogumaster·카카오가 막혀 있어 둘 다 서버에서 돌린다.
- 어드민: `GET /admin`(페이지 `admin/index.html`, 빌드 없는 HTML 하나) + `/admin/api/*`(로그인 토큰, `src/routes/admin.js`). `.env` 의 `ADMIN_PASSWORD`(로그인)·`KAKAO_REST_KEY`(가게 검색)·`KAKAO_JS_KEY`(지도). 어드민이 넣은 출연은 `appearances.source = 'admin'`, 고친 가게는 `places.admin_edited` — 수집 스크립트를 다시 돌려도 지우거나 덮지 않는다.
- 테스트 APK 배포: 공개 페이지 `GET /download`(로그인 없음, 내려받기 버튼 + PC 용 QR, noindex) · `/download/matcast.apk` · `/download/info`. 파일은 어드민 'APK 배포' 탭에서 올린다(768KB 조각 — nginx 기본 1MB 제한 회피, 첫 조각 zip 확인, 최대 300MB). 저장은 `APK_DIR`(기본 `/app/downloads`) = docker-compose 이름 있는 볼륨 `apk`. 코드 `src/download/`. MHz-BE 와 같은 방식.
- 이후: 가게 댓글(`comments` → places.id).

## 원칙

- 비밀번호·키는 `.env`에만. 커밋하지 않는다.
- 스키마 변경은 `db/migrations/`에 새 번호 파일을 추가하고 `npm run migrate`(기존 파일 수정 금지). seed 는 `db/seed.sql`(프로그램) → `db/seeds/*.sql`(프로그램별 가게, import 스크립트가 생성) 순서, 모두 upsert.
- 테스트: `npm test` (node:test + PGlite 인메모리 Postgres, 실제 DB 불필요).
