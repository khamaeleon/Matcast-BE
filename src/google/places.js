// Google Places API (New) — 가게 사진·영업시간.
// 약관상 서버에 계속 저장해도 되는 건 place id 뿐이다. 사진·영업시간은 요청 때 받아 메모리에 잠깐만 둔다(routes/details.js).
// 사진 media 주소에는 API 키가 붙으므로 앱에 주지 않고, 서버가 키 없는 photoUri 를 받아 넘긴다.
const BASE = 'https://places.googleapis.com/v1';
const MATCH_RADIUS_M = 150;

const norm = (s) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

function meters(a, b) {
  const R = 6_371_000;
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** 검색 결과 중 우리 가게: 150m 안, 이름이 겹치는 곳 먼저, 그다음 가까운 곳 */
export function pickCandidate(candidates, spot) {
  const want = norm(spot.name);
  const scored = candidates
    .filter((c) => c.location)
    .map((c) => {
      const got = norm(c.displayName?.text ?? '');
      return {
        id: c.id,
        d: meters(spot, { lat: c.location.latitude, lng: c.location.longitude }),
        named: got.length > 1 && (got.includes(want) || want.includes(got)),
      };
    })
    .filter((c) => c.d <= MATCH_RADIUS_M)
    .sort((a, b) => Number(b.named) - Number(a.named) || a.d - b.d);
  return scored[0]?.id ?? null;
}

/** 사진 이름은 places/<id>/photos/<id> 모양만 — 그 밖의 값으로 다른 주소를 부르지 못하게 */
export const isPhotoName = (s) => typeof s === 'string' && /^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/.test(s);

export function createGooglePlaces({ key, fetchImpl = fetch }) {
  const call = async (url, opts) => {
    const res = await fetchImpl(url, opts);
    if (!res.ok) throw new Error(`Google Places 실패 (HTTP ${res.status})`);
    return res.json();
  };

  return {
    async findPlaceId({ name, address, lat, lng }) {
      const body = await call(`${BASE}/places:searchText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.id,places.displayName,places.location' },
        body: JSON.stringify({
          textQuery: [name, address].filter(Boolean).join(' '),
          languageCode: 'ko',
          maxResultCount: 5,
          locationBias: { circle: { center: { latitude: lat, longitude: lng }, radius: 300 } },
        }),
      });
      return pickCandidate(body.places ?? [], { name, lat, lng });
    },

    async details(googlePlaceId) {
      const body = await call(`${BASE}/places/${encodeURIComponent(googlePlaceId)}?languageCode=ko`, {
        headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'photos,regularOpeningHours.weekdayDescriptions,googleMapsUri' },
      });
      return {
        photos: (body.photos ?? []).slice(0, 8).map((p) => ({
          name: p.name,
          width: p.widthPx,
          height: p.heightPx,
          attributions: (p.authorAttributions ?? []).map((a) => ({ name: a.displayName, uri: a.uri ?? null })),
        })),
        openingHours: body.regularOpeningHours?.weekdayDescriptions ?? null,
        googleMapsUri: body.googleMapsUri ?? null,
      };
    },

    async photoUri(photoName, maxWidth) {
      const body = await call(`${BASE}/${photoName}/media?maxWidthPx=${maxWidth}&skipHttpRedirect=true&key=${encodeURIComponent(key)}`);
      return body.photoUri;
    },
  };
}
