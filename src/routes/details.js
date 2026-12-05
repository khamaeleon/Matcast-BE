// 가게 사진·영업시간 (Google Places)
//
// GET /places/:id/details   { photos: [{ url, width, height, attributions }], openingHours, googleMapsUri }
// GET /photos?name=&w=      사진 — 키 없는 Google 사진 주소로 302
//
// 장소 id 는 처음 요청 때 찾아 DB 에 저장(약관상 저장 가능). 못 찾으면 30일 동안 다시 찾지 않는다.
// 사진·영업시간은 저장하지 않고 메모리에 잠깐만 둔다.
import { isPhotoName } from '../google/places.js';

const EMPTY = { photos: [], openingHours: null, googleMapsUri: null };
const DETAILS_TTL_MS = 6 * 60 * 60 * 1000;
const PHOTO_TTL_MS = 50 * 60 * 1000;
const RETRY_MISS_DAYS = 30;

function ttlCache(ttl, max = 500) {
  const m = new Map();
  return {
    get(k) {
      const e = m.get(k);
      if (!e || e.at + ttl < Date.now()) return undefined;
      return e.v;
    },
    set(k, v) {
      if (m.size >= max) m.delete(m.keys().next().value);
      m.set(k, { v, at: Date.now() });
    },
  };
}

export default async function detailsRoutes(app, { query, google }) {
  const detailsCache = ttlCache(DETAILS_TTL_MS);
  const photoCache = ttlCache(PHOTO_TTL_MS);

  app.get('/places/:id/details', async (req, reply) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return reply.code(404).send({ error: 'not found' });
    const [place] = await query(
      `select id, name, address, lat, lng, google_place_id,
              (google_checked_at > now() - interval '${RETRY_MISS_DAYS} days') as recently_checked
         from places where id = $1 and status = 'active'`,
      [id],
    );
    if (!place) return reply.code(404).send({ error: 'not found' });
    if (!google) return EMPTY;

    let gid = place.google_place_id;
    if (!gid) {
      if (place.recently_checked) return EMPTY;
      gid = await google.findPlaceId(place).catch((e) => {
        req.log.warn({ err: e.message }, 'Google 장소 검색 실패');
        return undefined;
      });
      if (gid === undefined) return EMPTY; // 일시 오류 — 기록하지 않고 다음에 다시
      await query('update places set google_place_id = $2, google_checked_at = now() where id = $1', [id, gid]);
      if (!gid) return EMPTY;
    }

    let d = detailsCache.get(gid);
    if (!d) {
      try {
        d = await google.details(gid);
        detailsCache.set(gid, d);
      } catch (e) {
        req.log.warn({ err: e.message }, 'Google 장소 정보 실패');
        return EMPTY;
      }
    }
    reply.header('cache-control', 'private, max-age=3600');
    return {
      photos: d.photos.map((p) => ({ url: `/photos?name=${encodeURIComponent(p.name)}&w=800`, width: p.width, height: p.height, attributions: p.attributions })),
      openingHours: d.openingHours,
      googleMapsUri: d.googleMapsUri,
    };
  });

  app.get('/photos', async (req, reply) => {
    const { name, w } = req.query ?? {};
    if (!google || !isPhotoName(name)) return reply.code(400).send({ error: 'bad photo' });
    const width = Math.min(Math.max(Number.parseInt(w, 10) || 800, 100), 1600);
    const key = `${name}@${width}`;
    let uri = photoCache.get(key);
    if (!uri) {
      try {
        uri = await google.photoUri(name, width);
        photoCache.set(key, uri);
      } catch {
        return reply.code(502).send({ error: 'photo unavailable' });
      }
    }
    reply.header('cache-control', 'private, max-age=1800');
    return reply.redirect(uri, 302);
  });
}
