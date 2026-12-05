# Matcast-BE

맛캐스트(가칭) API 서버. 앱: [Matcast-FE](https://github.com/khamaeleon/Matcast-FE)

```
GET /health      상태 확인
GET /places      active 가게 + 프로그램 뱃지 + 출연 목록
GET /programs    활성 프로그램
GET /places/:id/details   사진·영업시간 (Google Places, GOOGLE_PLACES_API_KEY 필요)
GET /photos?name=&w=      사진 (키 없는 Google 주소로 302)
```

## 로컬

```bash
npm install
npm test                       # PGlite 인메모리 DB, 실제 DB 불필요
cp .env.example .env           # DATABASE_URL 등
npm run migrate && npm start   # http://127.0.0.1:4110
```

## 데이터 가져오기 (또간집)

1. `data/ttoganjip/episodes.json`, `candidates.json` 작성 (형식: `docs/superpowers/plans/2026-12-05-matcast-mvp.md` Task 4)
2. `.env` 에 `KAKAO_REST_KEY` → `npm run import -- ttoganjip`
3. 출력된 숨김(확인 필요) 목록을 `overrides.json` 에 approve / reject / manual 로 정리 → 다시 실행
4. 생성된 `db/seeds/ttoganjip.sql` 커밋 → 서버에서 `migrate`

## 배포 (MHz-BE 와 같은 서버들)

1. **DB 서버(EC2-AdPilot-DB)** — PostgreSQL 에 새 DB·계정 (다른 DB 는 건드리지 않는다)
   ```sql
   create role matcast_app login password '비밀번호';
   create database matcast owner matcast_app;
   ```
   `pg_hba.conf` 에 MHz 와 같은 방식으로 DailyNews 서버 사설 IP → `matcast` DB / `matcast_app` 허용 → `select pg_reload_conf();`
2. **DailyNews 서버** — 클론 후
   ```bash
   cp .env.example .env   # DATABASE_URL 채우기
   docker compose up -d --build
   docker compose run --rm api node scripts/migrate.js
   curl http://127.0.0.1:4110/health
   ```
3. **nginx** — `deploy/nginx-matcast.conf` → `/etc/nginx/conf.d/matcast.conf`, `sudo nginx -t && sudo systemctl reload nginx`
4. **Route 53 / ALB** — `matcast.api.adpilot.co.kr` 레코드를 기존 ALB 로, ALB 리스너(443)에 호스트 규칙 `matcast.api.adpilot.co.kr` → DailyNews 서버 대상 그룹(80). AdPilot·MHz 규칙은 건드리지 않는다.
5. 확인: `curl https://matcast.api.adpilot.co.kr/health` → `{"ok":true}`
