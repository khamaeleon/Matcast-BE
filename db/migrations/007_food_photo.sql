-- 어드민이 등록한 음식 사진(가게마다 한 장). food_photo = 파일 키(내용 해시), 파일은 FOOD_PHOTO_DIR 볼륨에 <키>.jpg · <키>-s.jpg.
-- 수집 seed 는 이 두 열을 건드리지 않아 다시 돌려도 남는다.
alter table places add column food_photo text;
alter table places add column food_photo_credit text;
