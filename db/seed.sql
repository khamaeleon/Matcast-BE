-- 여러 번 실행해도 안전하다 (on conflict do nothing). 프로그램별 가게 데이터는 db/seeds/*.sql
insert into programs (id, name, short_name, color, channel_url, is_active, sort_order)
values ('ttoganjip', '또간집', '또간집', '#FF6B3D', 'https://www.youtube.com/@STUDIO_SUZE', true, 1)
on conflict (id) do nothing;

insert into programs (id, name, short_name, color, channel_url, is_active, sort_order)
values ('tasty_guys', '맛있는 녀석들', '맛녀', '#2F6FEB', null, true, 2)
on conflict (id) do nothing;
