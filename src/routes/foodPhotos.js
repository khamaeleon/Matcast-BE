// 음식 사진(어드민이 등록한 것)
//
// GET    /food-photos/<키>.jpg · <키>-s.jpg            공개 파일
// PUT    /admin/api/places/:id/food-photo              { large, thumb, credit } — base64 JPEG. 올리기·바꾸기
// PATCH  /admin/api/places/:id/food-photo              { credit }
// DELETE /admin/api/places/:id/food-photo
import { foodPhotoOf } from '../photos/store.js';

export async function foodPhotoFiles(app, { store }) {
  app.get('/food-photos/:file', async (req, reply) => {
    const buf = await store.read(req.params.file);
    if (!buf) return reply.code(404).send({ error: 'not found' });
    return reply.type('image/jpeg').header('cache-control', 'public, max-age=31536000, immutable').header('x-content-type-options', 'nosniff').send(buf);
  });
}

/** 로그인 확인이 걸린 어드민 API 안에서 부른다(routes/admin.js) */
export function registerFoodPhotoAdmin(api, { query, store }) {
  const url = '/places/:id/food-photo';
  const decode = (v) => Buffer.from(typeof v === 'string' ? v : '', 'base64');
  const credit = (v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) : null);
  const load = async (req) => (await query('select id, food_photo from places where id = $1', [Number(req.params.id) || 0]))[0];
  /** 아무 가게도 안 쓰는 파일만 지운다(같은 사진을 두 가게가 쓸 수 있다) */
  const cleanUp = async (key) => {
    if (!key) return;
    try {
      const used = await query('select 1 from places where food_photo = $1 limit 1', [key]);
      if (!used.length) await store.remove(key);
    } catch (e) {
      // 저장은 이미 끝났다 — 안 쓰는 파일이 남을 뿐이라 실패로 알리지 않는다
      api.log.error(e, `안 쓰는 음식 사진 정리 실패: ${key}`);
    }
  };
  const missing = (reply) => reply.code(404).send({ error: '없는 가게예요' });

  api.put(url, async (req, reply) => {
    const place = await load(req);
    if (!place) return missing(reply);
    const large = decode(req.body?.large);
    const thumb = decode(req.body?.thumb);
    const err = store.check(large, thumb);
    if (err) return reply.code(400).send({ error: err });
    const key = await store.save(large, thumb);
    try {
      await query('update places set food_photo = $2, food_photo_credit = $3, updated_at = now() where id = $1', [place.id, key, credit(req.body?.credit)]);
    } catch (e) {
      await cleanUp(key);
      throw e;
    }
    if (place.food_photo !== key) await cleanUp(place.food_photo);
    return { foodPhoto: foodPhotoOf(key, credit(req.body?.credit)) };
  });

  api.patch(url, async (req, reply) => {
    const place = await load(req);
    if (!place) return missing(reply);
    if (!place.food_photo) return reply.code(404).send({ error: '등록한 음식 사진이 없어요' });
    await query('update places set food_photo_credit = $2, updated_at = now() where id = $1', [place.id, credit(req.body?.credit)]);
    return { foodPhoto: foodPhotoOf(place.food_photo, credit(req.body?.credit)) };
  });

  api.delete(url, async (req, reply) => {
    const place = await load(req);
    if (!place) return missing(reply);
    await query('update places set food_photo = null, food_photo_credit = null, updated_at = now() where id = $1', [place.id]);
    await cleanUp(place.food_photo);
    return { foodPhoto: null };
  });
}
