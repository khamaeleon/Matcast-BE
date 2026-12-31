-- 출석체크: 한 사람이 하루(한국 시간) 한 번. 리워드 플랫폼이 pending 을 읽어 지급하고 paid 로 바꾼다(금액은 그쪽에서 정한다)
create table attendances (
  user_id    bigint not null references users(id) on delete cascade,
  day        date not null,                 -- 한국 날짜
  status     text not null default 'pending' check (status in ('pending', 'paid')),
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);
