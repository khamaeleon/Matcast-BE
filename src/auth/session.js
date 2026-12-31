// 앱 로그인 토큰: 앱에는 임의의 긴 값, DB 에는 그 해시만.
import { createHash, randomBytes, randomInt } from 'node:crypto';

const DAYS = 180;
export const sha256 = (v) => createHash('sha256').update(v).digest('base64url');
export const newNickname = () => `맛손님${randomInt(10000, 100000)}`;

const ID_COLUMN = { kakao: 'kakao_id', google: 'google_id' };

/** 카카오·구글이 알려 준 번호로 회원을 찾거나 만든다 */
export async function upsertUser(query, providerId, provider = 'kakao') {
  const col = ID_COLUMN[provider];
  if (!col) throw new Error(`모르는 로그인: ${provider}`);
  const [u] = await query(`insert into users (${col}, nickname) values ($1, $2)
                           on conflict (${col}) do update set ${col} = excluded.${col} returning id`, [providerId, newNickname()]);
  return u.id;
}

export async function createSession(query, userId) {
  const token = randomBytes(32).toString('base64url');
  await query('delete from sessions where expires_at < now()');
  await query(`insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '${DAYS} days')`, [sha256(token), userId]);
  return token;
}

export const bearer = (req) => (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');

/** 요청의 토큰 → 회원. 토큰이 없으면 null, 있는데 틀리거나 끝났으면 undefined */
export async function userOf(query, req) {
  const token = bearer(req);
  if (!token) return null;
  const [u] = await query('select u.id, u.nickname, u.kakao_id from sessions s join users u on u.id = s.user_id where s.token_hash = $1 and s.expires_at > now()', [sha256(token)]);
  return u;
}

/** 로그인해야 쓰는 API 의 preHandler — req.user 에 회원을 넣는다 */
export const requireUser = (query) => async (req, reply) => {
  const user = await userOf(query, req);
  if (!user) return reply.code(401).send({ error: '로그인해 주세요' });
  req.user = user;
};
