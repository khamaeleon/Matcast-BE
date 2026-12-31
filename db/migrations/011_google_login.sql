-- 구글 로그인: 회원은 카카오나 구글 중 하나로 가입한다(둘은 서로 다른 회원)
alter table users add column google_id text unique;   -- 구글 계정 번호(sub). 이름·이메일은 받지 않는다
alter table users alter column kakao_id drop not null;
alter table users add constraint users_login_check check (kakao_id is not null or google_id is not null);
