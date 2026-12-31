-- 후기 사진. 앱이 먼저 올리고(review_id 없음) 후기를 쓰거나 고칠 때 붙인다. 파일은 REVIEW_PHOTO_DIR 의 <key>.jpg·<key>-s.jpg
create table review_photos (
  key        text primary key,              -- 짐작할 수 없는 임의 값
  user_id    bigint not null references users(id) on delete cascade,
  review_id  bigint references reviews(id) on delete cascade,
  position   int not null default 0,
  created_at timestamptz not null default now()
);
create index review_photos_review_idx on review_photos (review_id, position);
create index review_photos_user_idx on review_photos (user_id, created_at);

-- 사진을 함께 올린 후기는 포인트를 더 준다. 금액은 리워드 플랫폼이 정한다
alter table reward_events add column with_photo boolean not null default false;
