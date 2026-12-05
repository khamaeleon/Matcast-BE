-- 가게 정보: 카카오 로컬 API 의 업종 분류(category_name)와 카카오맵 장소 페이지 링크(place_url)
alter table places add column category text;
alter table places add column kakao_url text;
