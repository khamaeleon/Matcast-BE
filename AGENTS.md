# 맛캐스트(Matcast, 가칭) — Backend (Node.js API 서버)

방송 맛집 모음집 지도 앱 [Matcast-FE](https://github.com/khamaeleon/Matcast-FE)에 가게 데이터를 내려주는 API 서버.

- 진행 상황·남은 확인·정해 둔 것: `docs/handoff.md` — 작업을 시작하면 먼저 읽는다
- 설계: `docs/superpowers/specs/2026-12-05-matcast-design.md`, 구현 계획: `docs/superpowers/plans/2026-12-05-matcast-mvp.md`
- 구조와 스펙은 MHz-BE(khamaeleon/Mhz-BE)를 따른다: Fastify 5 + pg, ESM, `node --env-file=.env`(Node 20.6 이상).
- 사용자는 한국어로 소통한다. 답변·커밋 메시지·주석은 한국어.

## 명령

```bash
npm test                              # node:test + PGlite 인메모리 Postgres (실제 DB 불필요)
npm run dev                           # --watch, http://127.0.0.1:4110 (.env 필요)
npm run migrate                       # db/migrations → db/seed.sql → db/seeds/*.sql
npm run fetch:dogumaster -- <id>      # 도구마스터 TV맛집지도 → data/<id>/
npm run fetch:youtubeplace [-- <id>…] # 유튜브 플레이스 채널 → data/<id>/ (인자 없으면 전부)
npm run import -- <id>                # 카카오 매칭 → db/seeds/<id>.sql
```

서버(EC2, docker-compose)에서 수집·import·migrate 하는 법은 `docs/handoff.md`, 처음 배포는 `README.md`.

## 코드 위치

- `src/app.js`(앱 조립) · `src/server.js` · `src/db.js`
- `src/routes/public.js` — `GET /health`, `/places`, `/programs`, `/config`, `/privacy`(개인정보처리방침 `src/privacy/page.html` — 모으는 정보·받는 회사·보관 기간을 바꾸면 함께 고친다)
- `src/ads/settings.js` — 앱 광고(AdMob) 설정: 어드민 '광고 관리'가 `app_config` 의 `ads` 를 고치고 앱이 `GET /config` 로 읽는다. 저장한 적이 없으면 두 위치 모두 테스트 광고
- `src/routes/details.js` + `src/google/places.js` — `GET /places/:id/details`, `/photos`
- `src/routes/admin.js` + `src/admin/auth.js` + `admin/index.html` — 어드민
- `src/download/` — 테스트 APK 배포(`/download`)
- `src/auth/`(카카오·구글 로그인, 세션) + `src/routes/auth.js` — `/auth/*`, `/me`. `src/reviews/store.js` + `src/routes/reviews.js` — 가게 후기와 어드민 후기 관리
- `src/routes/foodPhotos.js` + `src/photos/store.js` — 어드민이 등록한 음식 사진(`GET /food-photos/<키>.jpg`)
- `src/kakao/` 카카오 검색·매칭, `src/import/` 수집 데이터 → seed SQL, `scripts/import/` 실행 스크립트
- `data/<program>/` 수집 원본(`episodes.json`, `candidates.json`, `overrides.json`, `NOTES.md`). `data/*/.cache/` 는 git 제외

## 데이터 모델

- 가게(`places`)가 중심 단위. 회차 출연은 `appearances`(place ↔ episode). 프로그램(`programs`)은 카테고리처럼 쓰이고 앱에서 뱃지로 보인다.
- 한 가게가 여러 프로그램·회차에 나오면 `places` 한 행(같은 `kakao_place_id`)에 출연이 여러 개.
- 앱에는 `status = 'active'` 가게만 내려준다. `hidden`(확인 필요·제외), `closed`(폐업·이전).
- 가게 위치·전화·업종은 항상 카카오 검색 결과를 쓴다(원본 사이트 좌표는 쓰지 않는다). 사이트의 소개 글·메뉴 사진은 가져오지 않는다.
- 사진·영업시간은 Google Places API (New). 약관상 저장은 `google_place_id` 만, 사진·영업시간은 메모리 캐시만. 키는 서버 `.env` 의 `GOOGLE_PLACES_API_KEY`(앱에 넣지 않음). 사진에는 촬영자 출처 표시 필수.
- 프로그램(`db/seed.sql` + 수집 스크립트):
  - 또간집 — 직접 조사(EP.105~) + 유튜브 플레이스(EP.1~104)
  - 도구마스터 TV맛집지도: 맛있는 녀석들·백반기행·생활의 달인·3대천왕·수요미식회
  - 유튜브 플레이스 채널 10개: 먹을텐데·맛있겠다 Yummy·회사랑·섬마을훈태·정육왕·츄릅켠·김사원 세끼·떡볶퀸·더들리·비밀이야(회차=영상, 또간집 외엔 올린 날짜 순번)
  - 추천 맛집(`my_picks`) — 방송이 아닌 직접 추천. 어드민에서 회차 0 으로 등록
- 어드민: `GET /admin`(빌드 없는 HTML 하나) + `/admin/api/*`(로그인 토큰). `.env` 의 `ADMIN_PASSWORD`(로그인)·`KAKAO_REST_KEY`(가게 검색)·`KAKAO_JS_KEY`(지도). 어드민이 넣은 출연은 `appearances.source = 'admin'`, 고친 가게는 `places.admin_edited` — 수집 스크립트를 다시 돌려도 지우거나 덮지 않는다.
- 음식 사진(앱 카드·상세의 대표 사진): 어드민 가게 수정 화면에서 가게마다 한 장 + 출처. 직접 찍었거나 써도 된다고 허락받은 사진만. 브라우저가 1200px·400px JPG 로 줄여 올리고, 열은 `places.food_photo`(내용 해시 키)·`food_photo_credit`, 파일은 `FOOD_PHOTO_DIR`(기본 `/app/food-photos`) = 이름 있는 볼륨 `food-photos`. **원본이 이 볼륨에만 있으니 `docker-compose down -v` 를 쓰지 않는다.** 수집·seed 는 이 열을 건드리지 않는다. 사진이 없는 가게는 앱이 그림을 보여 준다.
- 테스트 APK 배포: 공개 페이지 `GET /download`(로그인 없음, 내려받기 버튼 + PC 용 QR, noindex) · `/download/matcast.apk` · `/download/info`. 파일은 어드민 'APK 배포' 탭에서 올린다(768KB 조각 — nginx 기본 1MB 제한 회피, 첫 조각 zip 확인, 최대 300MB). 저장은 `APK_DIR`(기본 `/app/downloads`) = docker-compose 이름 있는 볼륨 `apk`.

- 후기: `users`·`sessions`(토큰은 해시만)·`reviews`·`review_reports`·`user_blocks`·`reward_events`(009), 후기 사진 `review_photos`(012, 후기마다 5장까지, 파일은 `REVIEW_PHOTO_DIR` = 볼륨 `review-photos`, 로그인한 사람만 볼 수 있고 후기를 지우거나 탈퇴하면 파일도 지운다), 출석체크 `attendances`(010, 한국 날짜로 하루 한 번). 로그인 전에는 개수와 뜻 없는 흐린 글 2개만 내려준다 — **실제 후기 글을 로그인 없이 내보내지 않는다.** 포인트는 후기는 가게마다 한 번(사진이 있으면 `with_photo` — 더 준다), 출석은 하루 한 번 대상만 기록(지급은 리워드 서버가 생기면). 카카오는 `.env` `KAKAO_LOGIN=1`, 구글은 `GOOGLE_LOGIN_CLIENT_ID`·`GOOGLE_LOGIN_CLIENT_SECRET` 이 있을 때만 켜지고 앱에는 켜진 것만 보인다(`GET /config` 의 `logins`). 카카오와 구글로 각각 가입하면 다른 회원이다(011). 켜는 순서는 `docs/handoff.md`.

## 원칙

- 비밀번호·키는 `.env`에만. 커밋하지 않는다.
- 스키마 변경은 `db/migrations/`에 새 번호 파일을 추가하고 `npm run migrate`(기존 파일 수정 금지). seed 는 `db/seed.sql`(프로그램) → `db/seeds/*.sql`(프로그램별 가게, import 스크립트가 생성) 순서, 모두 upsert. seed 하나가 실패해도 나머지는 넣고 실패한 파일·이유를 알려 준다.
- 수집 대상 사이트를 늘리기 전에 약관을 확인한다(블루리본은 수집 금지 — `docs/handoff.md`).
