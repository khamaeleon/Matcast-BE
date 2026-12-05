-- 맛캐스트 초기 스키마: 프로그램 → 회차, 가게(places) ← 출연(appearances)
-- 가게가 중심 단위다. 한 가게가 여러 프로그램·회차에 나오면 places 한 행에 appearances 가 여러 개 붙는다.

create table programs (
  id          text primary key,              -- 예: ttoganjip
  name        text not null,
  short_name  text not null,                 -- 앱 뱃지에 쓰는 짧은 이름
  color       text not null,                 -- 뱃지 색 (#RRGGBB)
  channel_url text,
  is_active   boolean not null default true,
  sort_order  int not null default 0
);

create table episodes (
  id           bigserial primary key,
  program_id   text not null references programs(id),
  episode_no   int not null,
  title        text not null,
  video_id     text not null,
  region       text not null,
  published_at date,
  is_overseas  boolean not null default false,
  unique (program_id, episode_no)
);

create table places (
  id             bigserial primary key,
  name           text not null,
  address        text,
  lat            double precision check (lat between 33 and 39),
  lng            double precision check (lng between 124 and 132),
  phone          text,
  kakao_place_id text unique,
  status         text not null default 'hidden' check (status in ('active', 'hidden', 'closed')),
  note           text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (status <> 'active' or (lat is not null and lng is not null))
);

create table appearances (
  id         bigserial primary key,
  place_id   bigint not null references places(id) on delete cascade,
  episode_id bigint not null references episodes(id) on delete cascade,
  rank       int check (rank >= 1),
  menu       text,
  sources    text[] not null default '{}',
  unique (place_id, episode_id)
);

create index appearances_episode_idx on appearances (episode_id);
