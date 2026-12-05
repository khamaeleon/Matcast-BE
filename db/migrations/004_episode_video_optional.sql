-- 영상(유튜브) 링크가 없는 회차도 있다 (TV 프로그램의 옛 회차, 회차 미확인 묶음)
alter table episodes alter column video_id drop not null;
