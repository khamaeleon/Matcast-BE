-- 여러 번 실행해도 안전하다 (on conflict do nothing). 프로그램별 가게 데이터는 db/seeds/*.sql
insert into programs (id, name, short_name, color, channel_url, is_active, sort_order)
values ('ttoganjip', '또간집', '또간집', '#FF6B3D', 'https://www.youtube.com/@STUDIO_SUZE', true, 1)
on conflict (id) do nothing;

insert into programs (id, name, short_name, color, channel_url, is_active, sort_order)
values ('tasty_guys', '맛있는 녀석들', '맛녀', '#2F6FEB', null, true, 2)
on conflict (id) do nothing;

insert into programs (id, name, short_name, color, channel_url, is_active, sort_order) values
  ('baekban', '식객 허영만의 백반기행', '백반', '#16A34A', null, true, 3),
  ('life_master', '생활의 달인', '달인', '#7C3AED', null, true, 4),
  ('three_kings', '백종원의 3대천왕', '3대', '#DC2626', null, true, 5),
  ('wednesday_food', '수요미식회', '수요', '#0D9488', null, true, 6)
on conflict (id) do nothing;
