# 인수인계 — 지금 어디까지 왔나 (2026-12-07 처음 씀, 2026-12-30 갱신)

claude.ai 채팅(클라우드 세션)에서 하던 작업을 Claude Code(로컬)로 옮기면서 남긴 메모. 
가장 최근 상태는 맨 아래 '앱 디자인 개편'을 본다. 새 세션은 이 파일과 두 저장소의 AGENTS.md(CLAUDE.md 는 `@AGENTS.md` 한 줄)를 먼저 읽는다.

- 저장소: Matcast-BE · Matcast-FE, 둘 다 브랜치 `main` (로컬: `~/IdeaProjects/matcast/`)
- 서버: EC2 `/srv/matcast/Matcast-BE`, docker-compose(`docker-compose` 명령), nginx 뒤 `https://matcast.api.adpilot.co.kr`
- 원격 주소가 옮겨졌다는 안내가 나온다 → `git remote set-url origin https://github.com/khamaeleon/Matcast-BE.git` (FE 도 같은 방식)

## 지금 들어 있는 것

**데이터(프로그램)**
- 또간집(직접 조사 EP.105~ + 유튜브 플레이스 EP.1~104)
- 도구마스터 TV맛집지도: 맛있는 녀석들·백반기행·생활의 달인·3대천왕·수요미식회 (`npm run fetch:dogumaster -- <id>`)
- 유튜브 플레이스(youtubeplace.co.kr/youtubeData.json) 10개 채널: 먹을텐데·맛있겠다 Yummy·회사랑·섬마을훈태·정육왕·츄릅켠·김사원 세끼·떡볶퀸·더들리·비밀이야 (`scripts/import/youtubeplace.js`, 회차=영상, 또간집 외엔 올린 날짜 순번)
- 추천 맛집(`my_picks`, 별 아이콘): 방송이 아닌 직접 추천. 어드민 '가게 등록'에서 프로그램 '추천 맛집', 회차 0
- 수집 순서: fetch → `scripts/import/run.js <id>`(카카오 매칭, `.cache` 재사용) → `scripts/migrate.js`

**서버 기능**: `GET /places`, 가게 상세(Google Places 사진·영업시간), 어드민 `/admin`(가게 검색·등록·목록·수정, APK 배포 탭), 공개 `/download`(APK + QR)

**어드민 디자인(2026-12-10)**: MHz 운영 어드민과 같은 다크 색상·밑줄 탭·입력창·패널 스타일 적용. 헤더에 앱과 같은 간판·웃는 캐릭터 로고(선택한 3번 시안을 단순화한 벡터)를 넣고 강조색은 맛캐스트 주황(#FF7A1F), 강조색 위 글자는 잉크색(#15122E)으로 맞춤. 가게 검색은 첨부 지도 서비스 화면처럼 좌측 검색 결과·우측 지도 구성에 가게 클릭 시 상세 및 방송 등록 패널을 지도 위로 겹쳐 표시(닫으면 지도 전체 표시, 각 패널 독립 스크롤). 전체 최대 폭 1120px·좌우 여백 복원. 검색 수·선택 강조·닫기·빈 결과 안내를 제공하고 좁은 화면은 검색 결과 아래 지도와 상세 오버레이 배치. 사진·리뷰는 검색 API에 없어 추가하지 않음. 로컬 테스트 데이터로 검색·기존 등록 안내·방송 등록·닫기·빈 결과·390px 가로 넘침 확인. APK 탭은 760px 기준 중앙 정렬. 로컬 브라우저 로그인·탭 전환 확인, 서버 테스트 79개 통과. 운영 배포는 아직 하지 않음.

**앱**: 지도(카카오 WebView, 클러스터, 핀 탭→이름·시트, 두 번 탭→상세), 목록(20개씩), 프로그램 탭(카드 → 회차), MY(저장·가봤어요·화이트/다크), 소개 화면, 아이콘·스플래시(ChatGPT 시안 → `scripts/make-icons.py`), `npm run apk -- x.y.z` → `dist/`

## 서버에서 돌리는 법 (이미지 안에 data/·.env 가 없어서)

```bash
# 배포: 빌드 → migrate → 올리기 순서(새 코드가 새 열을 읽어서, 먼저 올리면 migrate 전까지 /places 가 오류)
cd /srv/matcast/Matcast-BE && git pull && docker-compose build api
docker-compose run --rm -v "$PWD/db:/app/db" api node scripts/migrate.js
docker-compose up -d

# 수집
V="-v $PWD/data:/app/data -v $PWD/db:/app/db"
docker-compose run --rm $V api node scripts/import/youtubeplace.js           # 또는 dogumaster.js <id>
docker-compose run --rm $V api node scripts/import/run.js <program id>
docker-compose run --rm -v "$PWD/db:/app/db" api node scripts/migrate.js
```

작업 공간(클라우드)에서는 dogumaster·카카오·youtubeplace·Google·Gradle 이 막혀 있었다. 로컬 Claude Code 에서는 열려 있을 수 있다.

**로고 변경(2026-12-10)**: 선택한 3번 시안의 간판·웃는 캐릭터를 SVG로 정리. 손가락·모자 장식을 줄이고 7단위 선 굵기 통일. 앱 기본·적응형·단색 아이콘, 스플래시, 소개 화면 마크, favicon과 어드민 헤더에 같은 원본 적용. clean prebuild와 릴리스 APK 빌드 완료(`dist/matcast-1.0.1-release.apk`, versionCode 2). 타입 검사·테스트 61개 통과, 어드민 브라우저 확인. 운영 서버 배포·APK 업로드·실기기 확인은 아직. 생성 스크립트 `Matcast-FE/scripts/make-icons.py`는 rsvg-convert 또는 `MATCAST_SHARP_MODULE`로 지정한 sharp로 PNG를 만든다.

## 확인이 남은 것

- [x] 서버: 유튜브 플레이스 수집·import·migrate — 2026-12-10 `/places` 에 active 가게 4010곳, 채널 10개 모두 나옴(백반 755·달인 712·맛녀 479·Yummy 434·수요 364·3대 281·또간집 252·회사랑 193·츄릅켠 171·김사원 162·훈태 151·정육왕 145·먹을텐데 113·떡볶퀸 100·더들리 83·비밀이야 82·추천 6)
- [ ] 서버: 프로그램별 '숨김(확인 필요)' 목록 정리(어드민 또는 `overrides.json`)
- [x] 서버: migrate 005·006 — 2026-12-10 `/programs` 에 '추천 맛집'(006), 어드민으로 넣은 추천 맛집 6곳이 `/places` 에 나옴(005)
- [ ] 서버: 생활의 달인 날짜 수정 반영(fetch:dogumaster life_master → import → migrate) — 공개 API 에 방송일이 없어 밖에서는 확인 못 함. 서버 DB 에서 `episodes` 의 life_master 방송일 확인
- [ ] 앱: 새 아이콘·스플래시는 `npx expo prebuild --clean` 후 빌드해야 보인다. 실기기 확인 아직
- [x] 앱: 유튜브 채널 10개 선 아이콘 추가(큰 아이콘·작은 칩용), 2026-12-10 타입 검사·테스트 61개 통과
- [x] APK: 업로드·`/download` 동작 — 2026-12-06 올린 APK(34.9MB, 표시 버전 1.0.0)가 `/download/info` 에 있음
- [ ] APK: 앱·package-lock·Expo 버전 1.0.1, Android versionCode 2로 통일. 2026-12-10 clean prebuild 후 새 아이콘·스플래시·채널 아이콘을 포함한 `Matcast-FE/dist/matcast-1.0.1-release.apk` 빌드 완료. 서버 업로드·실기기 확인은 남음(기존 공개 APK 표시 1.0.0). 빌드 스크립트는 macOS 기본 Android SDK 경로 자동 탐색
- [ ] 서버 저장소: git 에 있는 seed 는 `db/seeds/ttoganjip.sql` 하나. `data/` 도 ttoganjip·tasty_guys 둘뿐. 나머지 프로그램 seed·수집 데이터는 서버에서만 만들어져 있음 — 커밋할지(용량) 서버에만 둘지 정하기

## 정해 둔 것 / 하지 않기로 한 것

- 블루리본(bluer.co.kr)은 수집하지 않는다: 지역 검색이 유료이고, 약관 제18조가 수동 정리까지 포함한 수집을 금지. 제휴(사전 서면 허가)로만.
- 도구마스터·유튜브 플레이스 데이터는 개인 사용 기준. 공개 출시 전 각 사이트 약관 확인.
- 가게 위치·전화·업종은 항상 카카오 검색 결과를 쓴다(원본 사이트 좌표는 안 씀). 사이트의 소개 글·메뉴·사진은 가져오지 않는다.
- 이미지 생성은 ChatGPT(내장 브라우저의 chatgpt.com, 사용자 구독)로. 키·비밀번호는 `.env` 에만.

## 이후 할 일 후보

가게 댓글(`comments`), 프로그램별 영상 링크·재생, 수요미식회 '미확인' 회차(581곳) 페이징, 또간집 색이 브랜드 주황과 겹치는 문제, 지도 '근처 방송 맛집' 띠(시안 E), 클러스터 탭 시 선택 해제.

## 로고 원본 복원 (2026-12-10)

사용자가 단순화한 벡터와 승인 시안이 다르다고 수정 요청. FE `assets/design/logo-reference/approved-concept.png`에 승인 시안을 보관하고, 배경 분리 이미지 `icon.png`·`mark.png`를 원본으로 사용. 모자띠·기울어진 얼굴·손가락·한입 모양·두 줄 강조를 유지한다. 앱 아이콘·적응형·단색·스플래시·favicon·소개 화면을 시안 하단 왼쪽의 흰색 심볼·주황 배경으로 통일. `node scripts/make-icons.mjs`(개발 의존성 sharp)로 파생 PNG를 생성하며 기존 Python 명령도 호환. SVG는 새 PNG를 담는 래퍼라 이전 벡터가 재사용되지 않는다. 어드민은 `admin/logo.png`를 `/admin/logo.png`로 제공해 사용. FE 타입 검사·테스트 61개 및 BE 테스트 80개 통과. 현재 프로젝트 버전 1.0.12로 clean prebuild·릴리스 APK 재빌드 완료(`Matcast-FE/dist/matcast-1.0.12-release.apk`, versionCode 4). APK의 버전과 번들 서버 주소·키 포함 검사 통과. 운영 배포·실기기 확인은 하지 않음.

## 가게 선택 시 지도 포커스 (2026-12-10)

어드민 상세 패널과 지도의 실제 크기로 가려지지 않은 영역을 계산하고, 카카오 지도 투영 좌표 변환으로 선택한 가게 핀을 그 영역 중앙에 배치한다. 데스크톱은 상세 패널 오른쪽, 좁은 화면은 상세 패널 아래에 표시한다(모바일 상세 높이 최대 60%). 지도 크기가 바뀔 때도 선택한 가게에 맞춰 다시 배치한다. 포커스 테스트 4개로 상세 열림·닫힘·모바일·지도 밖 패널을 검증. 운영 배포는 하지 않음.

## 가게 목록 UI 통일 (2026-12-10)

가게 목록도 등록 화면과 같은 좌측 검색·필터·목록 + 우측 지도 구성. 가게 선택 시 목록을 숨기지 않고 수정 폼을 지도 위 오버레이로 표시하며, 활성 수정 패널을 기준으로 핀의 오른쪽 포커스를 계산한다. 닫으면 기존 목록과 지도 마커를 복원한다. 프로그램·상태 필터와 페이지 이동 유지, 저장 결과는 왼쪽 목록에 즉시 반영. 목록·상세 요청 순서가 뒤바뀌어도 이전 응답이 선택을 덮어쓰지 않게 처리. `hidden` 상태 뱃지와 숨김 CSS 충돌도 수정. 서버 테스트 84개 통과. 운영 배포는 하지 않음.

## 관리 메뉴 구조 (2026-12-10)

상위 탭을 가게 관리·광고 관리·APK 배포로 정리. 가게 관리 하위에 가게 등록·가게 목록을 배치하고 다른 상위 탭에서 돌아오면 마지막 하위 탭을 유지한다. 광고 관리는 추후 광고 ID 편집을 연결할 준비 화면만 추가했으며 저장 API나 광고 설정은 아직 구현하지 않았다. 브라우저에서 상위·하위 전환과 복귀 상태 확인. 운영 배포는 하지 않음.

## FE 디자인 시안·스켈레톤 (2026-12-10)

현재 코드의 지도·목록·프로그램·MY 디자인을 분석하고 동네 맛집 수첩/방송 편집실/골목 식당/도시 탐색 4개 시안 생성. 시안 선택·디자인 구현은 아직. 별도 요청한 스켈레톤은 `Matcast-FE/src/components/Skeleton.tsx`로 지도 SDK 준비·프로그램 필터·목록·프로그램·MY 첫 로딩·상세 사진/영업시간 API 로딩에 적용. 캐시 데이터가 있으면 기존 내용을 유지하고 오류·빈 결과에는 스켈레톤을 남기지 않는다. 캐시·서버 가게 응답과 함께 프로그램 목록도 출연 정보에서 미리 만들어 초기 빈 목록을 줄였다. 타입 검사·테스트 63개 통과. APK 재빌드·실기기 확인은 아직.

## 어드민 레이아웃 MHz 방식으로 변경 (2026-12-15)

MHz 운영 어드민(`mhz.api.adpilot.co.kr/admin`)의 현재 틀에 맞춰 위쪽 밑줄 탭·알약 하위 탭을 없애고, 고정 상단 바(블러)와 왼쪽 세로 메뉴(가게 관리 › 가게 등록·가게 목록 / 광고 관리 / APK 배포)로 바꿨다. 선택한 상위 메뉴는 회색 배경, 하위 메뉴는 주황 글자. 가게 등록·목록은 메뉴 오른쪽 전체를 써서 왼쪽 검색/목록(340px, 제목·설명 추가)과 오른쪽 지도, 지도 위 상세 패널 구성을 유지. 광고 관리·APK 배포는 820px 가운데 섹션 카드. 760px 이하에서는 메뉴가 위쪽 가로 줄, 목록 아래 지도. 탭 전환 JS·요소 id 는 그대로. 로컬(PGlite + 가짜 검색)에서 로그인·검색·선택·목록·APK 화면과 390px 가로 넘침 없음 확인, 테스트 통과. 로컬 도메인이 카카오 지도 키에 등록되지 않아 지도 자체는 로컬에서 확인 못 함. 운영 배포는 하지 않음.

## 통합 어드민 허브 (2026-12-15)

여러 앱 어드민을 한 화면에서 쓰려고 새 저장소 `~/IdeaProjects/admin-hub`(정적 페이지, 원격 아직 없음)를 만들었다. `admin.adpilot.co.kr` 에서 왼쪽 앱 목록 + 오른쪽 iframe 으로 각 앱의 `/admin` 을 그대로 띄운다(로그인은 앱마다). 맛캐스트 `/admin` 은 `frame-ancestors 'self' <허브>` CSP 를 보낸다(`src/admin/hub.js`, `.env` `ADMIN_HUB_ORIGINS`, 기본 `https://admin.adpilot.co.kr`). MHz-BE 도 같은 방식으로 `/admin` 만 허브 허용(x-frame-options 제외). 남은 것: DNS·ACM 인증서(`*.api` 인증서는 `admin.adpilot.co.kr` 를 덮지 않음)·ALB 규칙·EC2 nginx(`deploy/nginx-admin.conf`), MHz·맛캐스트 재배포.

## 앱 웹 버전 + 어드민 휴대폰 미리보기 (2026-12-15)

FE 를 Expo 웹으로 빌드(`react-native-web`·`@expo/metro-runtime` 추가)해 `https://matcast.api.adpilot.co.kr/web/` 로 서비스하도록 FE `Dockerfile`·`docker-compose.yml`(127.0.0.1:4111)·`deploy/nginx-web.conf`, BE `deploy/nginx-matcast.conf` 의 `/web/` 프록시를 추가. 웹 지도는 `KakaoMapFrame`(srcdoc iframe), API 는 같은 서버, `?preview=1` 은 소개·위치 권한 생략. 어드민 오른쪽 420px 에 휴대폰 틀(새로고침·새 창), 1280px 이하에서는 상단 '앱 미리보기' 버튼으로 여닫는 서랍. 로컬에서 웹 빌드·미리보기 표시·같은 서버 API 호출 확인, FE 테스트 87·BE 85 통과. 로컬 도메인은 카카오 키에 없어 지도는 운영 배포 후 확인 필요. 운영 배포는 하지 않음.

## 웹 버전 주소 변경 (2026-12-15)

웹을 `https://matcast.adpilot.co.kr/` 도메인 루트에서 서비스(사용자 배포). `/web` 기준으로 빌드된 번들이라 스크립트가 index.html 로 돌아와 빈 화면이었다 → FE 웹 빌드 기본을 루트 경로 + API 서버 주소로 바꾸고(`WEB_BASE_URL`·`WEB_API_URL` 로 변경 가능), 호스트 nginx 설정 `Matcast-FE/deploy/nginx-matcast-web.conf` 추가. BE 는 공개 API 에 `access-control-allow-origin: *`(어드민·download 제외, MHz-BE 와 같음), 어드민 미리보기 주소는 `/admin/api/config` 의 `webAppUrl`(`.env` `WEB_APP_URL`, 기본 위 주소). API 도메인의 `/web` 프록시는 뺐다. 카카오 [플랫폼 > Web] 에 `https://matcast.adpilot.co.kr` 등록 필요.

## 앱 디자인 개편 '한 그릇' + 음식 사진 등록 (2026-12-30)

앱 전체를 시안 A '한 그릇'으로 바꿨다(설계 `docs/superpowers/specs/2026-12-30-app-redesign-hangeureut-design.md`, 계획 같은 이름의 `plans/`, 지금 디자인 규칙은 FE `AGENTS.md` '디자인'). 위쪽 예전 디자인 기록보다 이 내용이 우선한다.

- **BE**: 어드민 가게 수정 화면에서 음식 사진 한 장과 출처를 올리고 바꾸고 지운다. 목록에 '사진 없음' 거르기. `/places` 에 `foodPhoto`(`url`·`thumbUrl`·`credit`, 없으면 null). 마이그레이션 `007_food_photo.sql`, 새 볼륨 `food-photos`.
- **FE**: 음식 그림 31종, 앱 아이콘·프로그램 아이콘 두 색 새 그림, Jua 글꼴, 화이트·다크 새 색, 모든 화면·핀·로딩·빈 화면. 도장·김·카드 떠오름 움직임('동작 줄이기'를 따른다). `@expo/vector-icons` 는 더 쓰지 않아 뺐다.
- 사진이 있는 가게는 사진, 없는 가게만 그림(사용자 결정). 사진은 어드민에서 직접 등록(사용자 결정).

**배포 순서** — 서버 먼저, 앱은 그다음(예전 앱은 `foodPhoto` 를 무시하므로 서버를 먼저 올려도 된다):

1. BE: 새 코드가 007 의 열과 008 의 표를 읽으므로 반드시 migrate 를 먼저 하고 올린다:
   ```bash
   cd /srv/matcast/Matcast-BE && git pull && docker-compose build api
   docker-compose run --rm -v "$PWD/db:/app/db" api node scripts/migrate.js
   docker-compose up -d
   ```
2. FE 웹: `cd /srv/matcast/Matcast-FE && git pull && docker-compose up -d --build`
3. APK: `npm run apk -- x.y.z`(글꼴이 앱에 심기므로 새 빌드 필요) → 어드민 'APK 배포'

**남은 확인**
- [ ] 실제 휴대폰: 움직임이 부드러운지, 내 위치 기준 가까운 순·거리(에뮬레이터에서는 위치를 못 받아 확인 못 함)
- [ ] 어드민에서 음식 사진 등록 시작(처음에는 모든 가게가 그림)
- [x] `/places` 가 6.7초 걸리던 문제(코드 고침 2026-12-30): 가게마다 출연 기록 전체를 다시 훑던 하위 쿼리 → 한 번에 묶기(실데이터 크기 로컬 2.2초 → 0.06초, 결과 같음), gzip 으로 2.6MB → 0.44MB. 마이그레이션 없음
- [x] 앱 저장 목록: 한 줄이 2MB 를 넘어 안드로이드가 읽지 못하던 것을 500곳씩 나눠 저장(`src/lib/placesCache.ts`). 비행기 모드에서도 지난 목록이 나온다
- [x] 위 서버 수정 운영 배포 — 2026-12-30 확인, `/places` 6.8초 → 0.34초, 0.46MB
- 지도에서 검색한 뒤 처음 누른 핀·카드는 확대(level 3), 그다음부터 배율 유지. 내 위치 버튼은 level 2 로 확대 — 1.0.5 부터
- [ ] 지도에서 카드만 넘겨도 상세(`PlaceDetail`)가 준비되면서 구글 상세·사진을 요청한다(요금) — 시트를 열 때만 부르게 할지 정하기

## 애드몹 광고: 목록·가게 상세 (2026-12-30)

사용자 결정: 목록과 가게 상세 두 곳만 먼저, 테스트 광고로. 종료 팝업 광고·프로그램 회차 광고는 나중에(종료 때 전면 광고는 애드몹이 막음 — 팝업 안 네이티브만 가능). 규칙은 FE `AGENTS.md` '광고'.

- **BE**: `008_app_config.sql`(`app_config`), `GET /config`, 어드민 '광고 관리'(테스트 광고만 / 위치별 켜기 / 안드로이드 광고 단위 ID). 배포 순서는 위와 같다(빌드 → migrate → 올리기).
- **FE**: `react-native-google-mobile-ads` 17.4.0(MHz 와 같은 버전). 네이티브 모듈이라 **새 APK** 가 있어야 광고가 나온다. 서버에 `/config` 가 없으면 광고만 안 나온다.
- 에뮬레이터 릴리스 빌드에서 두 위치 표시(애드몹 검사기 '문제 없음'), 다크·큰 글자, 못 받을 때·껐을 때 자리 없앰, 시트는 끝까지 올릴 때만 요청 확인.

**실제 광고를 켜기 전에**
- [ ] 약관 확인: 도구마스터·유튜브 플레이스에서 모은 정보(개인 사용 기준), 구글 사진, 카카오 지도 — 광고를 붙이면 상업적 이용
- [x] 애드몹 앱 'matcast'(Android, `~4130073695`)와 네이티브 광고 고급형 단위 `matcast-list`(`/7985558221`)·`matcast-detail`(`/7793986539`) — 코드 기본값으로 연결함(2026-12-30)
- [ ] 애드몹 앱 상태가 '검토 필요 / 광고 게재가 제한됨 — 스토어를 추가하여 한도 해제'. 구글 플레이에 올린 뒤 애드몹에서 스토어를 연결해야 풀린다
- [ ] 어드민 '광고 관리'에서 '테스트 광고만' 끄기
- [ ] 개인정보처리방침에 광고·광고 ID 사용 적기, 스토어에 올리면 '광고 포함'·데이터 보안 항목, `app-ads.txt`

## 새 로고 '젓가락 안테나'와 움직이는 스플래시 (2026-12-30)

사용자가 시안 3개 중 C 를 골라 예전 간판 캐릭터 로고를 바꿨다(위의 로고 기록과 '캐릭터를 다시 그리지 않는다'는 규칙은 더 이상 쓰지 않는다). 안테나가 젓가락인 웃는 텔레비전, 노란 바탕. 앱 아이콘·테마 아이콘·스플래시·소개 화면·웹 파비콘·어드민 로고에 적용. 원본과 만드는 법은 FE `AGENTS.md` '디자인'.

앱을 새로 켤 때마다 약 2.6초 움직이는 스플래시가 나온다(어드민 휴대폰 미리보기는 건너뜀). 에뮬레이터 릴리스 빌드에서 이어짐·다크·글자 1.3배·동작 줄이기 확인. 실제 휴대폰은 아직.

스플래시 소리(사용자 요청 '효과음·배경음·내레이션' 가운데 효과음 + 짧은 멜로디): earshot 으로 만든 소리를 ffmpeg 로 섞었다(상업 이용 가능, 출처 표기 필요 없음). 재료와 울리는 시각(ms): `tick/wood`+`tock/wood` 390·560(뒤는 2반음 위), `switch/lamp` 800, `note/marimba` C5 900·E5 1030·G5 1160·C6+C4 1330, `pop/mouth` 1720, 2350 부터 줄어듦. 내레이션은 넣지 않았다.

소개('시작하기') 화면 소리: 보글보글 '가마솥'(사용자가 시안 4개 — 뚝배기·방울방울·가마솥·뚜껑 달그락 — 에서 고름). earshot `pot/boil` 녹음 하나(seed 0)를 0.52배 속도로 늦춰 낮추고(약 11반음) 60~1300Hz 만 남긴 뒤 처음 0.7초·끝 2초를 줄인 4초, -27 LUFS.

- [ ] 1.0.5 APK(`Matcast-FE/dist/matcast-1.0.5-release.apk`) 어드민에 올리기 — 1.0.1 에는 예전 로고, 1.0.3 까지는 저장 목록을 못 읽는 문제가 있다
- [ ] 실제 휴대폰에서 스플래시·소개 화면 소리 크기·시각 듣기(가마솥 소리는 아주 낮아 작은 스피커에서 작을 수 있음)(에뮬레이터 녹음으로만 확인)
- [ ] BE·웹 배포(어드민 로고, 웹 파비콘·스플래시)
- [ ] 애드몹·카카오 디벨로퍼스 등에 올린 앱 아이콘이 있으면 새 아이콘으로 바꾸기

운영 서버의 BE 저장소는 `mvp` 를 보고 있어 2026-12-30 에 `main` 으로 바꾸도록 안내했다. 서버에만 있는 수집 데이터가 있으니 `git stash`·`reset --hard`·`clean` 금지.
