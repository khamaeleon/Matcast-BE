-- 앱 회원(카카오 로그인)·후기·포인트 대상 기록. 설계: docs/superpowers/specs/2026-12-30-reviews-login-design.md
create table users (
  id         bigserial primary key,
  kakao_id   text not null unique,          -- 카카오 회원번호(카카오 앱마다 다르다). 이름·이메일은 받지 않는다
  nickname   text not null,
  created_at timestamptz not null default now()
);

create table sessions (
  token_hash text primary key,              -- 토큰은 앱에만 있고 여기에는 SHA-256 만
  user_id    bigint not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index sessions_user_idx on sessions (user_id);

create table reviews (
  id         bigserial primary key,
  place_id   bigint not null references places(id) on delete cascade,
  user_id    bigint not null references users(id) on delete cascade,
  body       text not null,
  status     text not null default 'active' check (status in ('active', 'hidden')),
  created_at timestamptz not null default now(),
  updated_at timestamptz                    -- 고친 적이 없으면 null
);
create index reviews_place_idx on reviews (place_id, id desc);
create index reviews_user_idx on reviews (user_id, created_at);

create table review_reports (
  review_id  bigint not null references reviews(id) on delete cascade,
  user_id    bigint not null references users(id) on delete cascade,
  reason     text not null,
  created_at timestamptz not null default now(),
  primary key (review_id, user_id)
);

create table user_blocks (
  user_id    bigint not null references users(id) on delete cascade,
  blocked_id bigint not null references users(id) on delete cascade,
  primary key (user_id, blocked_id)
);

-- 포인트를 줄 대상. 한 사람이 가게마다 한 번. 리워드 플랫폼이 pending 을 읽어 지급하고 paid 로 바꾼다(금액은 그쪽에서 정한다)
create table reward_events (
  id         bigserial primary key,
  user_id    bigint not null references users(id) on delete cascade,
  place_id   bigint not null references places(id) on delete cascade,
  review_id  bigint references reviews(id) on delete set null,
  status     text not null check (status in ('pending', 'cancelled', 'paid')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, place_id)
);
