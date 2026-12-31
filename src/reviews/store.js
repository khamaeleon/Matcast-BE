// 후기 글 검사·가림, 포인트 대상 기록
import { randomInt } from 'node:crypto';

export const MIN = 10;
export const MAX = 500;
export const PREVIEWS = 2;
/** 후기 하나에 올릴 수 있는 사진 */
export const PHOTOS_MAX = 5;
const PREVIEW_MAX = 60;
const FILLER = '가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허고노도로모보소오조초코토포호';

/** 앞뒤 빈칸·겹친 빈 줄을 정리하고 길이를 본다 → { body } 또는 { error } */
export function parseBody(v) {
  const body = typeof v === 'string' ? v.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim() : '';
  const n = [...body].length;
  if (n < MIN) return { error: `후기를 ${MIN}자 이상 적어 주세요` };
  if (n > MAX) return { error: `후기는 ${MAX}자까지 쓸 수 있어요` };
  return { body };
}

/** 로그인 전에 보여 줄 흐린 글 — 길이와 띄어쓰기만 같은 뜻 없는 글자. 원래 글자는 하나도 나가지 않는다 */
export const scramble = (body) => [...body].slice(0, PREVIEW_MAX).map((c) => (/\s/.test(c) ? ' ' : FILLER[randomInt(FILLER.length)])).join('');

/** 이 사람·이 가게의 포인트 대상 기록을 지금 보이는 후기에 맞춘다(with_photo: 사진이 있는 후기가 있어 더 준다). 이미 지급한 것은 그대로 둔다 */
export const syncReward = (query, userId, placeId) => query(`
  insert into reward_events (user_id, place_id, review_id, status, with_photo)
  select $1::bigint, $2::bigint, r.id, case when r.id is null then 'cancelled' else 'pending' end,
         exists (select 1 from review_photos p join reviews x on x.id = p.review_id where x.user_id = $1 and x.place_id = $2 and x.status = 'active')
    from (select min(id) as id from reviews where user_id = $1 and place_id = $2 and status = 'active') r
  on conflict (user_id, place_id) do update set review_id = excluded.review_id, status = excluded.status, with_photo = excluded.with_photo, updated_at = now()
   where reward_events.status <> 'paid'`, [userId, placeId]);

/** 사진 파일을 지운다. DB 는 이미 끝났으니 실패해도 알리지 않고 기록만 남긴다(안 쓰는 파일이 남을 뿐이다) */
export const removeFiles = (store, keys, log) =>
  Promise.all(keys.map((key) => store.remove(key).catch((err) => log.error({ message: err.message, key }, '후기 사진 파일 지우기 실패'))));
