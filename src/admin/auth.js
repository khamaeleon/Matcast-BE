// 어드민 로그인: 비밀번호 하나(.env ADMIN_PASSWORD). 맞으면 12시간짜리 서명 토큰을 준다(서버에 저장하지 않음).
// 토큰 = "<만료 ms>.<HMAC-SHA256(만료, 비밀번호에서 만든 키)>" — 비밀번호를 바꾸면 기존 토큰은 모두 무효.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const TTL_MS = 12 * 60 * 60 * 1000;

const keyOf = (password) => createHash('sha256').update(`matcast-admin:${password}`).digest();
const sign = (password, exp) => createHmac('sha256', keyOf(password)).update(String(exp)).digest('base64url');
const same = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

/** 비밀번호 비교(길이 차이로 시간이 새지 않게 해시끼리 비교) */
export const passwordOk = (password, input) =>
  !!password && same(keyOf(password).toString('hex'), keyOf(String(input ?? '')).toString('hex'));

export const createToken = (password, now = Date.now()) => {
  const exp = now + TTL_MS;
  return `${exp}.${sign(password, exp)}`;
};

export function tokenOk(password, token, now = Date.now()) {
  if (!password || typeof token !== 'string') return false;
  const [exp, sig] = token.split('.');
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < now) return false;
  return same(sig, sign(password, Number(exp)));
}
