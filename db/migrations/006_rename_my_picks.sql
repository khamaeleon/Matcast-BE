-- '내 맛집' → '추천 맛집' (id my_picks 는 그대로 — 이미 등록한 가게의 출연이 이 id 를 가리킨다)
update programs set name = '추천 맛집', short_name = '추천' where id = 'my_picks';
