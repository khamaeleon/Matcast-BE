# 앱 디자인 개편 'A 한 그릇' + 음식 사진 등록 — 구현 계획

> 실행: superpowers:executing-plans (이 세션에서 직접). 단계는 `- [ ]` 로 표시.

**Goal:** 어드민에 등록한 음식 사진(없으면 음식 그림)이 보이는 A안 디자인으로 앱 전체를 바꾼다.

**Architecture:** 서버는 가게마다 사진 한 장(큰 것·작은 것)을 볼륨에 내용 해시 이름으로 두고 `/places` 에 `foodPhoto` 로 내려준다. 앱은 `foodKind(place)` 로 그림 종류를 정하고 `FoodImage` 하나가 사진/그림을 고른다. 그림은 SVG 문자열 한 벌을 RN(`SvgXml`)과 지도 HTML(`<symbol>`/`<use>`)이 같이 쓴다.

**Tech Stack:** Fastify 5·pg·node:test·PGlite / Expo 58·RN 0.88·react-native-svg 15.16·RN Animated·expo-font.

**Spec:** `docs/superpowers/specs/2026-12-30-app-redesign-hangeureut-design.md`

## Global Constraints

- 주석·문구·커밋 메시지는 한국어. 커밋·푸시·배포는 사용자가 말할 때만(각 작업 끝은 테스트 통과까지).
- 색 값은 `Matcast-FE/src/theme.ts` 와 그림 파일에만. 새 애니메이션 라이브러리 금지. 움직임은 `transform`·`opacity`, 600ms 이내, '동작 줄이기' 존중.
- 요청 본문 1MB 미만(큰 사진 600KB·작은 사진 100KB 이하). 기존 `/places` 필드는 그대로.
- 파일명에 `.native .ios .android .web` 금지.

## Review Focus

- 사진 주소가 404 이거나 오프라인 → 깨진 칸이 아니라 그림이 보인다 (작업 3 `FoodImage`)
- 예전 캐시에 `foodPhoto` 필드가 없음 → 그림 (작업 2 `foodPhotoOf`)
- 사진을 올리는 도중 다른 가게를 고름 → 처음 고른 가게에 저장되고 화면은 지금 가게를 보인다 (작업 1 어드민)
- 두 가게에 같은 사진, 한쪽만 지움 → 다른 쪽 사진은 남는다 (작업 1)
- 가게 이름이 아주 길거나 메뉴·지역이 없음 → 줄이 잘리되 겹치지 않는다 (작업 4)

---

### 작업 1: 음식 사진 등록 (서버·어드민)

**Files:** Create `src/photos/store.js`, `src/routes/foodPhotos.js`, `db/migrations/007_food_photo.sql`, `test/food-photo.test.js` · Modify `src/app.js`, `src/routes/{public,admin}.js`, `admin/index.html`, `Dockerfile`, `docker-compose.yml`

**Produces:** `GET /places[].foodPhoto: { url, thumbUrl, credit } | null` (주소는 `/food-photos/<key>.jpg`, `/food-photos/<key>-s.jpg`), `createFoodPhotoStore(dir) → { save(large, thumb), remove(key), path(name) }`
어드민 API: `PUT /admin/api/places/:id/food-photo` `{ large, thumb, credit }`(base64 JPEG), `PATCH …/food-photo` `{ credit }`, `DELETE …/food-photo`. 목록 거르기 `?photo=none`.

- [x] 실패하는 테스트: 올리기→`/places` 모양·파일 헤더, 바꾸면 옛 파일 없음, 지우면 null, 401, JPEG 아님 400, 600KB 초과 400, 없는 가게 404, 같은 사진 두 가게, seed 재실행 후 유지, 목록 거르기
- [x] 구현 → `npm test` 통과
- [x] 어드민 화면: 미리보기·고르기·지우기·출처, 브라우저에서 1200px/400px JPEG 로 줄이기

### 작업 2: 그림·규칙·테마·글꼴 (앱 기초)

**Files:** Create `src/art/food.ts`, `src/art/icons.ts`, `src/lib/foodKind.ts`, `src/lib/foodPhoto.ts`, `src/components/Icon.tsx`, `assets/fonts/Jua-Regular.ttf` + OFL · Modify `src/theme.ts`, `src/lib/programIcons.ts`, `src/api/places.ts`, `app/_layout.tsx`

**Produces:** `FOOD_KINDS: readonly FoodKind[]`(31), `foodSvg(kind, { steam? }): string`, `foodKind(place): FoodKind`, `foodPhotoOf(place): { url, thumbUrl, credit } | null`, `<Icon name size on? />`, `programIconSvg(id)`

- [x] 실패하는 테스트: 설계 문서의 표본 가게 + 어긋난 4곳, 31종 모두 그림 있음, 프로그램 17개 아이콘, 글자 대비 4.5
- [x] 구현 → `npm test`·`npm run typecheck`

### 작업 3: 공통 부품

**Files:** Create `src/components/{FoodImage,SaveButton,BroadcastPill,Pop}.tsx`, `src/lib/motion.ts` · Modify `src/components/{FloatingTabBar,Chip,ScreenTitle,SearchBar}.tsx`

**Produces:** `<FoodImage place size|style variant="thumb"|"large" steam? />`, `<SaveButton place />`, `<BroadcastPill place />`, `useReduceMotion(): boolean`

- [x] 구현, 사진 실패 시 그림으로 바뀌는지 확인(웹 화면에서 사진 파일을 치우고 봄)

### 작업 4: 목록·지도

**Files:** Modify `app/(tabs)/{list,index}.tsx`, `src/components/{PlaceRow,PlaceCarousel,ChannelBar,LocateButton,EmptyResults,SuggestList}.tsx`, `src/lib/kakaoMap.ts`

- [x] 핀 HTML 테스트(그림 정의 한 번, 핀은 참조) → 구현
- [x] 웹 390px 에서 확인

### ⛔ 여기서 멈추고 사용자 확인 — 도는 화면 + 그림·아이콘 전체 표

### 작업 5: 상세·지도 시트 — `PlaceDetail`, `PhotoStrip`, `IconAction`, `app/place/[id].tsx`, `DragSheet`; 도장·김 움직임

- [x] 구현 → 테스트, 웹(390·360px, 다크)과 안드로이드 에뮬레이터에서 확인. 여기서 멈추고 사용자 확인

### 작업 6: 프로그램·MY·소개·로딩·빈 결과 — `programs`, `my`, `intro`, `Skeleton`, `EmptyResults`
- [x] 프로그램 색 표지 + 크림색 접시 아이콘, 회차 목록('105화')은 한 줄씩 그려 가게 수백 곳도 바로 열림
- [x] MY 타일에 최근 가게 사진/그림, 빈 그릇 안내(`EmptyBowl`), 설정 카드
- [x] 소개(국밥 그릇·김, 배경 오른쪽 끊김 수정), 첫 로딩 김 나는 그릇, 새 카드 모양 스켈레톤, 빈 결과·불러오기 실패 화면
- [x] 테스트 114개·타입 검사, 웹(화이트·다크), 안드로이드 에뮬레이터 확인

### 작업 7: 다크·동작 줄이기·긴 이름 점검, `AGENTS.md`·`handoff.md` 갱신, 전체 검토
- [x] 지도 오류 문구를 쉬운 말로, '다시 시도'가 지도와 가게를 함께 다시 부른다
- [x] 폭 320px·큰 글자 1.3배·긴 이름·다크·동작 줄이기(탭 바와 카드 넘기기 포함) 점검
- [x] 별도 검토자의 전체 코드 검토 — 나온 8건 모두 수정
- [x] FE·BE `AGENTS.md`, `docs/handoff.md`(배포 순서 포함) 갱신
- [x] FE 테스트 112개, BE 테스트 96개, 타입 검사, 안드로이드 릴리스 빌드
- [ ] 커밋·배포(사용자가 말할 때), 실제 휴대폰 확인

