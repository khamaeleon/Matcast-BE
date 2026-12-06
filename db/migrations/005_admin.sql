-- 어드민 입력: 누가 넣은 출연인지(import | admin), 어드민이 고친 가게인지.
-- 수집 스크립트(db/seeds)를 다시 돌려도 어드민이 넣은 출연은 지우지 않고, 어드민이 고친 가게 정보는 덮지 않는다.
alter table appearances add column source text not null default 'import' check (source in ('import', 'admin'));
alter table places add column admin_edited boolean not null default false;
