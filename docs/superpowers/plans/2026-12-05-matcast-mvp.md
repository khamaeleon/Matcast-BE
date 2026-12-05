# 맛캐스트(Matcast) MVP 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 또간집 최근 10회(EP.105~114)의 순위 가게를 서버 DB에 넣고, Android 앱에서 내 위치 근처 핀으로 보여준다.

**Architecture:** MHz와 같은 2저장소 구조. Matcast-BE(Fastify + PostgreSQL, docker-compose)가 `GET /places`로 데이터를 내려주고, Matcast-FE(Expo SDK 58, expo-router)가 지도 한 화면에 그린다. 초기 데이터는 사람이(Claude가) 조사한 후보 파일을 카카오 로컬 API로 검증해 seed SQL로 만든다.

**Tech Stack:** BE — Node 22, Fastify 5, pg 8, node:test, @electric-sql/pglite(테스트 DB). FE — Expo ~58, TypeScript ~6, expo-router, zustand 5, AsyncStorage, react-native-maps, expo-location, jest-expo(순수 로직 테스트).

**Spec:** `docs/superpowers/specs/2026-12-05-matcast-design.md`

## Global Constraints

- 저장소: `khamaeleon/Matcast-BE`, `khamaeleon/Matcast-FE`. 두 저장소 모두 `CLAUDE.md`(MHz 형식, 한국어), 커밋 메시지·주석 한국어.
- BE는 MHz-BE 패턴을 따른다: ESM(`"type":"module"`), `node --env-file=.env`, `src/db.js`(pg Pool + `query`/`queryOne`), `scripts/migrate.js`(schema_migrations + `db/seed.sql`), 마이그레이션은 새 번호 파일만 추가.
- FE는 MHz-FE 패턴을 따른다: 패키지 버전은 MHz-FE `package.json`과 같은 SDK 58 라인, `src/api/client.ts`의 `apiGet<T>`(8초 타임아웃, `EXPO_PUBLIC_API_URL`), 파일명에 `.native/.ios/.android/.web` 금지, `StyleSheet.absoluteFillObject` 금지(`absoluteFill`만).
- 비밀값(DATABASE_URL, KAKAO_REST_KEY, Google Maps 키, ADMIN_PASSWORD)은 `.env`에만, 커밋 금지. `.env.example`에 이름만.
- 가게(`places`)가 중심 단위. 회차 출연은 `appearances`로 연결. 한 가게가 여러 프로그램에 나오면 프로그램 뱃지로 표시.
- 앱에는 `status = 'active'` 가게만 노출. 해외 회차 가게·순위 없는 가게는 넣지 않는다.
- Android만 확인(iOS 미확인). 개발 빌드 `npx expo run:android --device` 기준.
- API 포트 4110(MHz 4100과 겹치지 않게), 외부 주소 `https://matcast.api.adpilot.co.kr`.

## Review Focus

1. **같은 가게가 여러 회차·프로그램에 나옴** (같은 `kakao_place_id`) → 가게 행 하나, 출연 2건, 프로그램 뱃지는 중복 없이. → Task 4 import 테스트 + Task 2 API 테스트.
2. **위치 권한 거부** → 서울시청(37.5663, 126.9779)에서 지도가 열리고 핀은 정상 표시, 거리 문구는 숨김. → Task 7 `formatDistance(null)` 테스트 + Task 8 수동 확인.
3. **첫 실행에 서버 연결 실패(캐시 없음)** → 지도는 뜨고 "맛집 정보를 불러오지 못했어요 · 다시 시도" 표시. 캐시가 있으면 캐시로 핀 표시. → Task 7 store 테스트.
4. **`kakao_place_id`가 없는 가게의 길찾기** → `geo:lat,lng?q=가게명` 으로 기본 지도 앱. 카카오맵 미설치 시에도 같은 대체. → Task 7 `directionsUrl` 테스트.
5. **카카오 검색 결과의 상호가 "가게명 + 지점명"·띄어쓰기 차이** (예: `목포회관곱창` vs `목포회관 곱창 신당점`) → 공백·지점 접미사를 무시하고 일치로 본다. 다른 가게가 같은 지역에 비슷한 이름이면 `needs_review`. → Task 3 테스트.

---

## 파일 구조

```
Matcast-BE/
  CLAUDE.md  README.md  package.json  .env.example  .gitignore  .dockerignore
  Dockerfile  docker-compose.yml  deploy/nginx-matcast.conf
  docs/superpowers/specs/2026-12-05-matcast-design.md   (설계 문서 이동)
  docs/superpowers/plans/2026-12-05-matcast-mvp.md      (이 계획)
  db/migrations/001_init.sql   db/seed.sql   db/seeds/ttoganjip.sql (생성물)
  scripts/migrate.js
  scripts/import/run.js        후보 → 카카오 검증 → seed SQL
  src/db.js  src/server.js  src/routes/public.js
  src/kakao/search.js          카카오 로컬 API 호출
  src/kakao/match.js           후보와 검색 결과 비교(순수 함수)
  src/import/seedSql.js        검증 결과 → upsert SQL(순수 함수)
  data/ttoganjip/episodes.json  candidates.json  overrides.json
  test/helpers/pgliteDb.js  test/*.test.js

Matcast-FE/
  CLAUDE.md  README.md  package.json  app.json  eas.json  tsconfig.json  index.js  .env.example
  app/_layout.tsx  app/index.tsx            지도 화면 하나
  src/api/client.ts  src/api/places.ts
  src/store/places.ts                  zustand + AsyncStorage 캐시
  src/lib/geo.ts                            거리
  src/lib/links.ts                          유튜브·길찾기 URL
  src/components/PlaceCard.tsx  ProgramBadges.tsx  LocateButton.tsx
  src/theme.ts
  __tests__/geo.test.ts  links.test.ts  store.test.ts
```

---

### Task 1: BE 뼈대 + DB 스키마

**Files:**
- Create: `package.json`, `.env.example`, `.gitignore`, `CLAUDE.md`, `src/db.js`, `scripts/migrate.js`, `db/migrations/001_init.sql`, `db/seed.sql`, `test/helpers/pgliteDb.js`, `test/schema.test.js`
- Move: 설계 문서·이 계획을 `docs/superpowers/` 아래로

**Interfaces:**
- Produces: `query(text, params?) → Promise<rows[]>`, `queryOne(...) → Promise<row|null>` (MHz-BE `src/db.js`와 동일). `createTestDb() → Promise<{ query, close }>`: PGlite 인메모리에 `001_init.sql` 이후 모든 마이그레이션과 `db/seed.sql`을 적용한 DB.
- 테이블:
  - `programs(id text pk, name text not null, channel_url text, is_active bool default true, sort_order int default 0)`
  - `episodes(id bigserial pk, program_id text fk, episode_no int not null, title text not null, video_id text not null, region text not null, published_at date, is_overseas bool default false, unique(program_id, episode_no))`
  - `programs`에 `short_name text not null`, `color text not null`(뱃지, 예: `#FF6B3D`) 추가.
  - `places(id bigserial pk, name text not null, address text, lat double precision check (lat between 33 and 39), lng double precision check (lng between 124 and 132), phone text, kakao_place_id text unique, status text not null default 'hidden' check (status in ('active','hidden','closed')), note text, created_at/updated_at timestamptz default now())` — `status='active'` 이면 lat·lng not null(check).
  - `appearances(id bigserial pk, place_id bigint fk on delete cascade, episode_id bigint fk on delete cascade, rank int check (rank >= 1), menu text, sources text[] not null default '{}', unique(place_id, episode_id))`
- `db/seed.sql`: `insert into programs (id,name,short_name,color,channel_url,is_active,sort_order) values ('ttoganjip','또간집','또간집','#FF6B3D','https://www.youtube.com/@STUDIO_SUZE', true, 1) on conflict (id) do nothing;` 그리고 `\i` 대신 migrate.js가 `db/seeds/*.sql`을 이름순으로 이어서 실행.

- [ ] **Step 1: 실패하는 테스트 작성** — `test/schema.test.js`
  - `programs`에 `ttoganjip` 행이 있다.
  - `places`에 `status='active'`, `lat=null` insert → 오류. `status='open'` → 오류. `lat=37.5, lng=127.0, status='active'` → 성공.
  - 같은 `kakao_place_id` 두 번 → 오류. `appearances.rank=0` → 오류. 같은 `(place_id, episode_id)` 두 번 → 오류.
- [ ] **Step 2: 실행해 실패 확인** — `node --test test/` → FAIL(모듈 없음)
- [ ] **Step 3: 구현** — 위 파일들. `migrate.js`는 MHz-BE 것을 복사하고 seed 단계에서 `db/seed.sql` 다음 `db/seeds/*.sql`을 이름순 실행. `createTestDb`는 같은 순서를 PGlite에 적용.
- [ ] **Step 4: 통과 확인** — `npm test`(= `node --test test/`) → PASS
- [ ] **Step 5: 커밋** — `git commit -m "BE 뼈대와 programs·episodes·places·appearances 스키마"`

### Task 2: 공개 API

**Files:**
- Create: `src/server.js`, `src/routes/public.js`, `test/api.test.js`

**Interfaces:**
- Consumes: Task 1 `query`, `createTestDb`
- Produces: `buildApp({ query }) → FastifyInstance` (테스트에서 PGlite의 query 주입, `server.js`는 실제 pool로 listen `HOST`/`PORT`, 기본 127.0.0.1:4110)
  - `GET /health` → `{ ok: true }`
  - `GET /places` → `cache-control: public, max-age=300`, 배열 `Place[]`:
    `{ id, name, address, lat, lng, phone, kakaoPlaceId, programs: [{ id, shortName, color }], appearances: [{ programId, programName, episodeNo, episodeTitle, region, videoId, rank, menu }] }`
    — `status='active'` 가게 중 활성 프로그램 출연이 1건 이상인 것만. `programs`는 중복 없이 프로그램 `sort_order` 순, `appearances`는 프로그램 sort_order, episode_no desc 순. (json_agg로 한 쿼리)
  - `GET /programs` → 활성 프로그램 `{ id, name }[]`

- [ ] **Step 1: 실패하는 테스트** — 회차 1개 + 가게 3개(active, hidden, closed) 넣고 `app.inject`:
  - 가게 3개(active·hidden·closed) → `/places` 길이 1, 필드명이 위와 정확히 일치, `cache-control` 일치.
  - 프로그램 2개(`ttoganjip`, 테스트용 `test2`)에 같은 가게가 출연 → `programs` 길이 2(sort_order 순), `appearances` 길이 2. 같은 프로그램 2회 출연 → `programs` 길이 1, `appearances` 2.
  - 프로그램 `is_active=false` 의 출연만 있는 가게 → 빠짐.
  - `/health` → 200 `{ ok: true }`.
- [ ] **Step 2: 실패 확인** — `npm test`
- [ ] **Step 3: 구현** — `buildApp`. SQL 한 번에 join.
- [ ] **Step 4: 통과 확인** — `npm test`
- [ ] **Step 5: 커밋** — `"공개 API: /health, /places, /programs"`

### Task 3: 카카오 장소 매칭

**Files:**
- Create: `src/kakao/search.js`, `src/kakao/match.js`, `test/match.test.js`, `test/fixtures/kakao-*.json`

**Interfaces:**
- Produces:
  - `searchKakao(query: string, { key, fetchImpl = fetch }) → Promise<KakaoDoc[]>` — `GET https://dapi.kakao.com/v2/local/search/keyword.json?query=...&size=15`, 헤더 `Authorization: KakaoAK ${key}`. `KakaoDoc` = 카카오 응답 `documents[]` 원형(`id, place_name, address_name, road_address_name, x, y, phone, category_name`).
  - `normalizeName(s: string) → string` — 공백·특수문자 제거, 소문자, 끝의 `[가-힣A-Za-z0-9]+점` 지점 접미사 제거.
  - `matchPlace(candidate: { name, region, regionKeywords: string[] }, docs: KakaoDoc[]) → { status: 'active'|'needs_review'|'not_found', place?: { kakaoPlaceId, name, address, lat, lng, phone }, reason: string }`
    - 일치 후보 = `normalizeName(doc.place_name)`이 `normalizeName(candidate.name)`으로 시작하거나 같음, **그리고** 주소에 `regionKeywords` 중 하나 포함.
    - 일치 후보 정확히 1개 → `active`. 2개 이상 → `needs_review`(reason `"여러 곳 일치"`). 이름은 맞는데 지역이 다름 → `needs_review`(`"지역 불일치"`). 결과 없음/이름 불일치 → `not_found`.
    - 좌표: `lat = Number(doc.y)`, `lng = Number(doc.x)`, 주소는 `road_address_name || address_name`.

- [ ] **Step 1: 실패하는 테스트** (픽스처는 손으로 만든 카카오 응답)
  - `normalizeName('목포회관 곱창 신당점') === normalizeName('목포회관곱창')`
  - 이름 일치 1곳 + 주소에 `중구` → `active`, `place.lat === 37.56...`(픽스처 y 값)
  - 같은 이름 2곳 모두 지역 일치 → `needs_review`, reason `"여러 곳 일치"`
  - 이름 일치, 주소가 부산 → `needs_review`, `"지역 불일치"`
  - 빈 docs → `not_found`
  - `searchKakao`: 가짜 `fetchImpl`가 받은 URL·Authorization 헤더 검증, 비 200 → throw
- [ ] **Step 2: 실패 확인** — `npm test`
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — `npm test`
- [ ] **Step 5: 커밋** — `"카카오 장소 검색·매칭"`

### Task 4: 가져오기 파이프라인 (후보 → seed SQL)

**Files:**
- Create: `src/import/seedSql.js`, `scripts/import/run.js`, `test/seedSql.test.js`, `data/ttoganjip/{episodes,candidates,overrides}.json`(빈 배열/객체로 시작)

**Interfaces:**
- Consumes: Task 3 `searchKakao`, `matchPlace`
- 입력 형식:
  - `episodes.json`: `[{ episodeNo, title, videoId, region, regionKeywords: string[], publishedAt, isOverseas }]`
  - `candidates.json`: `[{ episodeNo, name, menu, rank, sources: string[], closedNote?: string }]`
  - `overrides.json`: `{ "<episodeNo>:<name>": { action: 'approve', kakaoPlaceId } | { action: 'reject', reason } | { action: 'manual', address, lat, lng, phone? } }`
- Produces:
  - `resolveCandidate(candidate, matchResult, override?) → { ...candidate, status: 'active'|'hidden'|'closed', place?, note }` — 우선순위: override > `closedNote`(→ `closed`) > match(`active`→active, `needs_review`→hidden, `not_found`→closed). `approve`는 match 결과 docs 중 해당 kakaoPlaceId로 확정, 없으면 hidden.
  - `buildSeedSql(programId, episodes, resolved) → string` — episodes는 `on conflict (program_id, episode_no) do update`. 가게: kakaoPlaceId가 있으면 `places on conflict (kakao_place_id) do update`(이미 다른 프로그램에서 들어온 가게면 같은 행에 붙음), 없으면(hidden 등) `(name, address)`로 기존 행을 찾아 쓰고 없으면 insert. places.status 는 이번 import 결과로 덮는다(가게 상태는 장소의 사실이라 프로그램과 무관). appearances는 `on conflict (place_id, episode_id) do update`. 문자열은 작은따옴표 이스케이프.
  - `node --env-file=.env scripts/import/run.js ttoganjip` → `db/seeds/ttoganjip.sql` 작성 + 콘솔에 상태별 개수와 `hidden` 목록(가게명·reason·카카오 후보 3개) 출력. 카카오 응답은 `data/ttoganjip/.cache/`에 저장(재실행 시 재사용, gitignore).

- [ ] **Step 1: 실패하는 테스트**
  - override `reject`가 match `active`를 이김 → `hidden`
  - `closedNote` 있음 → `closed`
  - override `manual` → `active`, 좌표는 override 값
  - `buildSeedSql`에 이름 `"할매's 국수"` → SQL에 `'할매''s 국수'`
  - `buildSeedSql` 결과를 `createTestDb()`에 **두 번** 실행해도 오류 없고 행 수 그대로
  - 같은 kakaoPlaceId 후보 2건(EP.110, EP.112) → places 1행, appearances 2행
- [ ] **Step 2: 실패 확인** — `npm test`
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — `npm test`
- [ ] **Step 5: 커밋** — `"후보·오버라이드 → seed SQL 파이프라인"`

### Task 5: 또간집 EP.105~114 데이터 수집 (조사 작업)

테스트 주도가 아닌 조사 작업. 결과물은 데이터 파일.

**Files:**
- Modify: `data/ttoganjip/episodes.json`, `candidates.json`, `overrides.json`
- Create: `db/seeds/ttoganjip.sql`(생성물)

- [ ] **Step 1: 회차** — 내장 브라우저로 `youtube.com/@STUDIO_SUZE/search?query=또간집 EP`에서 EP.105~114 제목·videoId 수집, 지역·`regionKeywords`(예: 신당 → `["중구","신당"]`) 기입. 해외 회차 없음 확인.
- [ ] **Step 2: 가게 후보** — 회차마다 웹 검색("또간집 EP.112 신당 순위" 등), **순위가 매겨진 가게만** 이름·메뉴·순위·출처 URL. 출처 2곳 이상 일치하면 확정, 1곳뿐이면 `sources`에 1개만 두고 Step 4에서 집중 확인.
- [ ] **Step 3: 실행** — 카카오 API는 작업 공간에서 막혀 있을 수 있음. 막혀 있으면 사용자 Mac(Matcast-BE 클론, `.env`에 `KAKAO_REST_KEY`)에서 `node --env-file=.env scripts/import/run.js ttoganjip` 실행을 요청하고 출력과 `.cache/`를 받아 진행.
- [ ] **Step 4: 검토** — 출력의 `hidden` 목록을 하나씩 카카오맵·정리 글로 확인해 `overrides.json`에 approve/reject/manual 기록 → 다시 실행.
- [ ] **Step 5: 검증** — `active` 가게마다 카카오맵 장소 페이지의 주소가 회차 지역과 맞는지 무작위 5곳 이상 확인. `npm test` PASS.
- [ ] **Step 6: 커밋** — `"또간집 EP.105~114 데이터"`

### Task 6: BE 배포 (사용자 서버)

사용자 서버에서 실행하는 단계. Claude는 파일과 명령을 준비하고, 서버 명령은 사용자가 실행하거나 승인한다.

**Files:**
- Create: `Dockerfile`(MHz-BE 것에서 downloads·docs 제외), `docker-compose.yml`(서비스 `api` 하나, `${MATCAST_BIND:-127.0.0.1}:${MATCAST_PORT:-4110}:4110`, healthcheck), `.dockerignore`, `deploy/nginx-matcast.conf`(server_name `matcast.api.adpilot.co.kr` → `127.0.0.1:4110`), `README.md`(아래 순서)

- [ ] **Step 1:** DB 서버에서 `create role matcast_app login password '...'; create database matcast owner matcast_app;` + pg_hba에 DailyNews 서버 사설 IP 허용(MHz와 같은 방식).
- [ ] **Step 2:** DailyNews 서버에 클론, `.env` 작성, `docker compose up -d --build`, `docker compose run --rm api node scripts/migrate.js`.
- [ ] **Step 3:** nginx 서버 블록 추가 → `nginx -t && systemctl reload nginx`. Route 53 `matcast.api.adpilot.co.kr` → 기존 ALB, ALB에 호스트 규칙 추가(AdPilot·MHz 규칙은 건드리지 않음).
- [ ] **Step 4: 확인** — `curl https://matcast.api.adpilot.co.kr/health` → `{"ok":true}`, `/places` 길이 = Task 5의 active 가게 수.
- [ ] **Step 5: 커밋** — `"배포 설정(docker-compose, nginx)"`

### Task 7: FE 뼈대 + 데이터 계층

**Files:**
- Create: `package.json`, `app.json`, `eas.json`, `tsconfig.json`, `index.js`, `.env.example`, `.gitignore`, `CLAUDE.md`, `src/api/client.ts`, `src/api/places.ts`, `src/store/places.ts`, `src/lib/geo.ts`, `src/lib/links.ts`, `__tests__/*.test.ts`

**Interfaces:**
- Consumes: Task 2 `/places` 응답
- Produces:
  - `type Place`, `type ProgramBadge`, `type Appearance` = Task 2 응답 필드 그대로(camelCase). (그룹핑은 서버가 이미 함)
  - `fetchPlaces() → Promise<Place[]>` (`apiGet('/places')`)
  - `distanceMeters(a: {lat,lng}, b: {lat,lng}) → number` (하버사인)
  - `formatDistance(m: number|null) → string|null` — null → null, `<1000` → `"350m"`(10m 단위 반올림), 그 이상 → `"1.2km"`.
  - `videoUrl(videoId) → 'https://www.youtube.com/watch?v=' + videoId`
  - `directionsUrl(place: Place) → string` — kakaoPlaceId 있으면 `kakaomap://place?id=${id}`, 없으면 `geo:${lat},${lng}?q=${encodeURIComponent(name)}`. `fallbackDirectionsUrl(place)` = 항상 geo 형식(카카오맵 미설치 시).
  - `usePlacesStore` (zustand): `{ places: Place[]; status: 'idle'|'loading'|'ready'|'error'; load(): Promise<void> }` — 시작 시 AsyncStorage `matcast:places:v1` 캐시를 먼저 places로, 이어서 fetch 성공 시 교체·저장, 실패 시 캐시가 있으면 `ready`, 없으면 `error`.
- `app.json`: 패키지 `com.khamaeleon.matcast`(임시), 이름 "맛캐스트", 세로 고정, `expo-location` 플러그인(사용 문구: "근처 맛집을 보여주려고 위치를 사용해요"), `android.config.googleMaps.apiKey`는 `app.config` 또는 env(`GOOGLE_MAPS_API_KEY`)에서 주입, `expo-build-properties` `android.buildArchs: ["arm64-v8a"]`(MHz와 같은 이유).

- [ ] **Step 1: 실패하는 테스트** (`jest-expo`)
  - `formatDistance(null) === null`, `(347) === '350m'`, `(1234) === '1.2km'`
  - `distanceMeters` 서울시청↔광화문(37.5759,126.9768) ≈ 1,000~1,200m
  - `directionsUrl` 두 경우 문자열 정확히 일치, `q`가 인코딩됨.
  - store: fetch 실패 + 캐시 없음 → `status 'error'`; fetch 실패 + 캐시 있음 → `'ready'`, places = 캐시; 성공 → AsyncStorage에 저장.
- [ ] **Step 2: 실패 확인** — `npx jest` → FAIL
- [ ] **Step 3: 구현** — MHz-FE `package.json`에서 SDK 58 버전 라인을 맞춰 필요한 것만(`expo`, `expo-router`, `expo-location`, `react-native-maps`, `zustand`, `@react-native-async-storage/async-storage`, `expo-build-properties`, `expo-dev-client`, `expo-status-bar`, `expo-linking`, `@expo/vector-icons`). `react-native-maps`·`expo-location` 버전은 `npx expo install`로.
- [ ] **Step 4: 통과 확인** — `npx jest` PASS, `npx tsc --noEmit` 오류 없음
- [ ] **Step 5: 커밋** — `"FE 뼈대와 데이터 계층(거리·링크·캐시)"`

### Task 8: 지도 화면

**Files:**
- Create: `app/_layout.tsx`, `app/index.tsx`, `src/components/PlaceCard.tsx`, `src/components/ProgramBadges.tsx`, `src/components/LocateButton.tsx`, `src/theme.ts`

**Interfaces:**
- Consumes: Task 7 전부

- 동작:
  - 시작: `usePlacesStore.load()`, 위치 권한 요청(`requestForegroundPermissionsAsync`). 허용 → 현재 위치로 `latitudeDelta 0.03` 영역, `showsUserLocation`. 거부/실패 → 서울시청(37.5663, 126.9779)·delta 0.05.
  - 핀: `places` 전부 `Marker`(핀 색 = 첫 프로그램 color, 프로그램 2개 이상이면 핀에 작은 숫자). 탭 → 하단 `PlaceCard`, 빈 지도 탭 → 카드 닫기.
  - `PlaceCard`: 가게명 + 프로그램 뱃지(`ProgramBadges`, shortName·color 알약 모양) / 주소 / `formatDistance` 결과(null이면 줄 숨김) / 출연 목록(`또간집 EP.112 · 신당 · 1등 · 메뉴`) / [영상 보기](첫 출연 영상, 출연이 여럿이면 항목마다 버튼) / [길찾기](`Linking.openURL(directionsUrl)` 실패 시 `fallbackDirectionsUrl`).
  - `LocateButton`: 우하단, 권한 있으면 내 위치로 이동, 없으면 권한 재요청.
  - `status === 'error'` → 상단 띠 "맛집 정보를 불러오지 못했어요" + [다시 시도](load).

- [ ] **Step 1: 구현** — 위 동작.
- [ ] **Step 2: 타입·테스트** — `npx tsc --noEmit`, `npx jest` PASS
- [ ] **Step 3: 기기 확인** (`.env`에 `EXPO_PUBLIC_API_URL=https://matcast.api.adpilot.co.kr`, `GOOGLE_MAPS_API_KEY`) — `npx expo run:android --device`(갤럭시 A17 또는 에뮬레이터):
  - 지도와 핀이 보인다(에뮬레이터는 위치를 신당으로 설정해 확인).
  - 핀 탭 → 카드, [영상 보기] → 유튜브, [길찾기] → 카카오맵 장소(미설치면 기본 지도).
  - 앱 설정에서 위치 권한 거부 → 서울시청에서 열리고 거리 줄 없음.
  - 비행기 모드 첫 실행(앱 데이터 삭제 후) → 오류 띠, 네트워크 복구 후 다시 시도 → 핀.
- [ ] **Step 4: 커밋** — `"지도 화면: 핀, 가게 카드, 내 위치"`

---

## 이후 단계 (이 계획 밖)
- 가게 댓글(`comments` → places.id, 로그인 방식과 함께 설계), 프로그램별 영상 보기 확장.
- 어드민 가게 입력(`/admin`, 카카오에서 찾기) — 설계 5.4, 1차 사용 후 별도 계획.
- 또간집 나머지 회차 확장(Task 5 반복), 다른 프로그램 추가.
- 앱 아이콘(레이더 콘셉트, ChatGPT로 생성), 앱 이름 확정.
