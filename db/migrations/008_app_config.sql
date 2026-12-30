-- 앱이 GET /config 로 읽는 설정. 어드민 '광고 관리'가 key 'ads' 를 고친다(없으면 src/ads/settings.js 의 기본값).
create table app_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
