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

-- 유튜브 맛집 채널(유튜브 플레이스 목록) — 또간집은 위의 ttoganjip 에 합친다
insert into programs (id, name, short_name, color, channel_url, is_active, sort_order) values
  ('meogeultende', '성시경의 먹을텐데', '먹텐', '#1F2937', 'https://www.youtube.com/channel/UCl23-Cci_SMqyGXE1T_LYUg', true, 7),
  ('yummy', '맛있겠다 Yummy', '맛있겠다', '#E11D48', 'https://www.youtube.com/channel/UCQA89gPDjJ-1M1o9bwdGF-g', true, 8),
  ('hoesarang', '회사랑', '회사랑', '#0284C7', 'https://www.youtube.com/channel/UCoLPofyAZuuq6v4EWrWRguw', true, 9),
  ('hoontae', '섬마을훈태', '훈태', '#0F766E', 'https://www.youtube.com/channel/UCkBoDzncl64EZ-Ggh4g5pCw', true, 10),
  ('jeongyukwang', '정육왕', '정육왕', '#991B1B', 'https://www.youtube.com/channel/UC1oXmhvYHVI2bApphh3IzuQ', true, 11),
  ('chureupkyeon', '츄릅켠', '츄릅켠', '#C026D3', 'https://www.youtube.com/channel/UCqVjsRNWQM-ZBl27Pp8qI5g', true, 12),
  ('kimsawon', '김사원 세끼', '김사원', '#4D7C0F', 'https://www.youtube.com/channel/UC-x55HF1-IilhxZOzwJm7JA', true, 13),
  ('tteokbokqueen', '떡볶퀸', '떡볶퀸', '#EA580C', 'https://www.youtube.com/channel/UCAoyR-sL6B0S93AMR-HVTvg', true, 14),
  ('dudley', '더들리', '더들리', '#6D28D9', 'https://www.youtube.com/channel/UCmJEpV4hLzGWLU5rrdOHMhQ', true, 15),
  ('bimiliya', '비밀이야', '비밀', '#475569', 'https://www.youtube.com/channel/UCaKQ7_GT0k8u_sL0nE2tgkA', true, 16)
on conflict (id) do nothing;

-- 추천 맛집: 방송이 아니라 직접 추천하는 가게(어드민 '가게 등록'에서 프로그램을 '추천 맛집'으로, 회차는 0)
insert into programs (id, name, short_name, color, channel_url, is_active, sort_order) values
  ('my_picks', '추천 맛집', '추천', '#DB2777', null, true, 0)
on conflict (id) do nothing;
